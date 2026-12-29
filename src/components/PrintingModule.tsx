import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  Flame,
  Layers,
  LayoutGrid,
  List,
  MessageCircle,
  Palette,
  Plus,
  Printer,
  RefreshCw,
  Ruler,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  InvoiceLine,
  InvoiceRecord,
  PrintingCategory,
  PrintingJobOrder,
  PrintingJobStage,
  PrintingPricingUnit,
  PrintingServiceItem,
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
  createDefaultPrintingServices,
  getPrintingConfig,
  PRINTING_CATEGORIES,
  PRINTING_STAGES,
} from '../data/printingDefaults';
import { buildWhatsAppChatUrl } from '../utils/whatsapp';
import { computeDocumentPaymentStatus } from '../utils/documentLinking';

interface PrintingModuleProps {
  biz: BusinessProfile;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onSaveInvoice: (inv: InvoiceRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onPrintInvoice: (inv: InvoiceRecord, docTitle?: string, autoPrint?: boolean) => void;
  onOpenSettings?: () => void;
  onOpenReports?: (tab: ReportTab) => void;
}

type PrintingTab = 'jobs' | 'new_job' | 'calculator' | 'services' | 'report';
type DimUnit = 'ft' | 'in' | 'm' | 'cm';

const PAPER_GSM_OPTIONS = [
  '60 gm',
  '70 gm',
  '80 gm',
  '90 gm',
  '100 gm',
  '115 gm',
  '130 gm',
  '135 gm',
  '150 gm',
  '170 gm',
  '210 gm',
  '250 gm',
  '300 gm',
  '350 gm',
  '400 gm',
  '440 gm',
];

function toFeet(val: number, unit: DimUnit): number {
  const safe = Math.max(0, Number(val) || 0);
  if (unit === 'in') return safe / 12;
  if (unit === 'm') return safe * 3.28084;
  if (unit === 'cm') return safe / 30.48;
  return safe;
}

function fromFeet(ftVal: number, unit: DimUnit): number {
  const safe = Math.max(0, Number(ftVal) || 0);
  if (unit === 'in') return Number((safe * 12).toFixed(2));
  if (unit === 'm') return Number((safe / 3.28084).toFixed(2));
  if (unit === 'cm') return Number((safe * 30.48).toFixed(2));
  return Number(safe.toFixed(2));
}

function extractPaperGsm(text?: string): string {
  if (!text) return '';
  const m = text.match(/(\d+\s*(?:gm|gsm))/i);
  return m ? m[1].replace(/gsm/i, 'gm').replace(/\s+/g, ' ').trim() : '';
}

function createNextJobNo(prefix: string, jobs: PrintingJobOrder[]): string {
  const maxNum = jobs.reduce((max, j) => {
    const digits = Number(String(j.jobNo || '').replace(/\D+/g, ''));
    return Number.isFinite(digits) && digits > max ? digits : max;
  }, 1000);
  return `${prefix}${maxNum + 1}`;
}

export const PrintingModule: React.FC<PrintingModuleProps> = ({
  biz,
  onUpdateBiz,
  onSaveInvoice,
  onPrintInvoice,
  onOpenSettings,
  onOpenReports,
}) => {
  const config = useMemo(() => getPrintingConfig(biz), [biz]);
  const services = useMemo(
    () =>
      biz.printingServices && biz.printingServices.length > 0
        ? biz.printingServices
        : createDefaultPrintingServices(biz.currency),
    [biz.printingServices, biz.currency]
  );
  const jobs = useMemo(() => biz.printingJobs || [], [biz.printingJobs]);

  // Seed default catalog once if empty
  useEffect(() => {
    if (!biz.printingServices || biz.printingServices.length === 0 || !biz.printingConfig) {
      onUpdateBiz((b) => ({
        ...b,
        printingConfig: b.printingConfig || getPrintingConfig(b),
        printingServices:
          b.printingServices && b.printingServices.length > 0
            ? b.printingServices
            : createDefaultPrintingServices(b.currency),
        printingJobs: b.printingJobs || [],
      }));
    }
  }, [biz.id]);

  const [activeTab, setActiveTab] = useState<PrintingTab>('jobs');
  const [notice, setNotice] = useState('');

  // Jobs filter & view
  const [jobSearch, setJobSearch] = useState('');
  const [jobCategoryFilter, setJobCategoryFilter] = useState<'All' | PrintingCategory>('All');
  const [jobStageFilter, setJobStageFilter] = useState<'all' | 'active' | PrintingJobStage>('active');
  const [jobViewMode, setJobViewMode] = useState<'board' | 'table'>('board');

  // Job Card print preview
  const [printJobPreview, setPrintJobPreview] = useState<PrintingJobOrder | null>(null);

  // New / Edit Job Form state
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [draftJobNo, setDraftJobNo] = useState('');
  const [draftDate, setDraftDate] = useState(todayStr());
  const [draftDueDate, setDraftDueDate] = useState(() => offsetDaysStr(config.defaultTurnaroundDays || 2));
  const [draftCustomerId, setDraftCustomerId] = useState('');
  const [draftCustomerName, setDraftCustomerName] = useState('');
  const [draftCustomerPhone, setDraftCustomerPhone] = useState('');
  const [draftServiceId, setDraftServiceId] = useState('');
  const [draftServiceName, setDraftServiceName] = useState('');
  const [draftCategory, setDraftCategory] = useState<PrintingCategory>('Graphic Design');
  const [draftPricingUnit, setDraftPricingUnit] = useState<PrintingPricingUnit>('per_piece');
  const [draftPriority, setDraftPriority] = useState<'Normal' | 'Urgent'>('Normal');
  const [draftStage, setDraftStage] = useState<PrintingJobStage>('design_pending');
  const [draftProofStatus, setDraftProofStatus] = useState<PrintingJobOrder['proofStatus']>('Not Started');
  const [draftDesigner, setDraftDesigner] = useState(config.designers[0] || '');
  const [draftOperator, setDraftOperator] = useState(config.pressOperators[0] || '');
  const [draftMachine, setDraftMachine] = useState(config.machines[0] || '');
  const [draftSizeSpec, setDraftSizeSpec] = useState('');
  const [draftDimUnit, setDraftDimUnit] = useState<DimUnit>('ft');
  const [draftWidthFt, setDraftWidthFt] = useState<number>(4);
  const [draftHeightFt, setDraftHeightFt] = useState<number>(3);
  const [draftQty, setDraftQty] = useState<number>(1);
  const [draftPaperMedia, setDraftPaperMedia] = useState(config.paperStocks[0] || '');
  const [draftPaperGsm, setDraftPaperGsm] = useState<string>('');
  const [draftPrintSides, setDraftPrintSides] = useState<PrintingJobOrder['printSides']>('Both Sides (4+4)');
  const [draftFinishingList, setDraftFinishingList] = useState<string[]>([]);
  const [draftArtworkNotes, setDraftArtworkNotes] = useState('');
  const [draftUnitRate, setDraftUnitRate] = useState<number>(0);
  const [draftDesignFee, setDraftDesignFee] = useState<number>(config.defaultDesignFee || 0);
  const [draftFinishingFee, setDraftFinishingFee] = useState<number>(0);
  const [draftDiscountAmt, setDraftDiscountAmt] = useState<number>(0);
  const [draftTaxPct, setDraftTaxPct] = useState<number>(config.taxPct || 0);
  const [draftMaterialCost, setDraftMaterialCost] = useState<number>(0);
  const [draftAdvancePaid, setDraftAdvancePaid] = useState<number>(0);
  const [servicePickerSearch, setServicePickerSearch] = useState('');
  const [servicePickerCategory, setServicePickerCategory] = useState<'All' | PrintingCategory>('All');

  // Services CRUD Modal
  const [serviceSearch, setServiceSearch] = useState('');
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [serviceForm, setServiceForm] = useState<{
    name: string;
    code: string;
    category: PrintingCategory;
    pricingUnit: PrintingPricingUnit;
    defaultSize: string;
    defaultPaper: string;
    unitPrice: number;
    costPrice: number;
    defaultDesignFee: number;
    estDays: number;
    active: boolean;
    description: string;
  }>({
    name: '',
    code: '',
    category: 'Offset Printing',
    pricingUnit: 'per_piece',
    defaultSize: '',
    defaultPaper: config.paperStocks[0] || '',
    unitPrice: 0,
    costPrice: 0,
    defaultDesignFee: 0,
    estDays: 2,
    active: true,
    description: '',
  });

  // Standalone Rate Calculator state
  const [calcMode, setCalcMode] = useState<'flex' | 'offset'>('flex');
  const [flexDimUnit, setFlexDimUnit] = useState<DimUnit>('ft');
  const [flexW, setFlexW] = useState<number>(10);
  const [flexH, setFlexH] = useState<number>(4);
  const [flexQty, setFlexQty] = useState<number>(1);
  const [flexRateSqFt, setFlexRateSqFt] = useState<number>(45);
  const [flexCostSqFt, setFlexCostSqFt] = useState<number>(22);
  const [flexFinishingExtra, setFlexFinishingExtra] = useState<number>(200);
  const [flexDesignExtra, setFlexDesignExtra] = useState<number>(500);
  const [flexMediaName, setFlexMediaName] = useState('Star Flex 340gsm');

  const [offQty, setOffQty] = useState<number>(1000);
  const [offPaperStock, setOffPaperStock] = useState<string>(config.paperStocks[0] || 'Art Card / Matte Card');
  const [offPaperGsm, setOffPaperGsm] = useState<string>('135 gm');
  const [offPaperSize, setOffPaperSize] = useState<string>('A4');
  const [offPaperCost, setOffPaperCost] = useState<number>(2200);
  const [offPlateCost, setOffPlateCost] = useState<number>(1200);
  const [offPrintCost, setOffPrintCost] = useState<number>(1000);
  const [offFinishCost, setOffFinishCost] = useState<number>(600);
  const [offDesignCost, setOffDesignCost] = useState<number>(500);
  const [offProfitPct, setOffProfitPct] = useState<number>(35);
  const [offJobTitle, setOffJobTitle] = useState('Custom Flyers / Offset Print Job');

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 4000);
  };

  // Computed Job Totals
  const draftDimWidthFt = useMemo(() => toFeet(draftWidthFt, draftDimUnit), [draftWidthFt, draftDimUnit]);
  const draftDimHeightFt = useMemo(() => toFeet(draftHeightFt, draftDimUnit), [draftHeightFt, draftDimUnit]);
  const draftSqFt = useMemo(() => {
    if (draftPricingUnit !== 'per_sqft') return 0;
    const area = draftDimWidthFt * draftDimHeightFt;
    return Number((area * Math.max(1, Number(draftQty) || 1)).toFixed(2));
  }, [draftPricingUnit, draftDimWidthFt, draftDimHeightFt, draftQty]);
  const draftSqMeters = useMemo(() => Number((draftSqFt / 10.7639).toFixed(2)), [draftSqFt]);

  const draftBasePrintAmt = useMemo(() => {
    if (draftPricingUnit === 'per_sqft') {
      return Number((draftSqFt * Math.max(0, Number(draftUnitRate) || 0)).toFixed(2));
    }
    if (draftPricingUnit === 'flat_fee') {
      return Number(Math.max(0, Number(draftUnitRate) || 0).toFixed(2));
    }
    return Number(
      (Math.max(1, Number(draftQty) || 1) * Math.max(0, Number(draftUnitRate) || 0)).toFixed(2)
    );
  }, [draftPricingUnit, draftSqFt, draftQty, draftUnitRate]);

  const draftTaxableSub = Math.max(
    0,
    draftBasePrintAmt +
      (Number(draftDesignFee) || 0) +
      (Number(draftFinishingFee) || 0) -
      (Number(draftDiscountAmt) || 0)
  );
  const draftTaxAmt = Number(((draftTaxableSub * Math.max(0, Number(draftTaxPct) || 0)) / 100).toFixed(2));
  const draftGrandTotal = Number((draftTaxableSub + draftTaxAmt).toFixed(2));
  const draftBalanceDue = Math.max(0, Number((draftGrandTotal - (Number(draftAdvancePaid) || 0)).toFixed(2)));
  const draftEstProfit = Number((draftGrandTotal - draftTaxAmt - (Number(draftMaterialCost) || 0)).toFixed(2));

  // Flex Calc Result
  const flexCalcResult = useMemo(() => {
    const wFt = toFeet(flexW, flexDimUnit);
    const hFt = toFeet(flexH, flexDimUnit);
    const perBannerSqFt = Number((wFt * hFt).toFixed(2));
    const totalSqFt = Number((perBannerSqFt * Math.max(1, flexQty)).toFixed(2));
    const totalSqMeters = Number((totalSqFt / 10.7639).toFixed(2));
    const mediaTotal = Number((totalSqFt * Math.max(0, flexRateSqFt)).toFixed(2));
    const totalSale = Number((mediaTotal + Math.max(0, flexFinishingExtra) + Math.max(0, flexDesignExtra)).toFixed(2));
    const totalCost = Number((totalSqFt * Math.max(0, flexCostSqFt)).toFixed(2));
    const profit = Number((totalSale - totalCost).toFixed(2));
    return { wFt, hFt, perBannerSqFt, totalSqFt, totalSqMeters, mediaTotal, totalSale, totalCost, profit };
  }, [flexDimUnit, flexW, flexH, flexQty, flexRateSqFt, flexCostSqFt, flexFinishingExtra, flexDesignExtra]);

  // Offset Calc Result
  const offsetCalcResult = useMemo(() => {
    const baseCost =
      Math.max(0, offPaperCost) +
      Math.max(0, offPlateCost) +
      Math.max(0, offPrintCost) +
      Math.max(0, offFinishCost);
    const markupAmt = Number(((baseCost * Math.max(0, offProfitPct)) / 100).toFixed(2));
    const totalSale = Number((baseCost + markupAmt + Math.max(0, offDesignCost)).toFixed(2));
    const safeQty = Math.max(1, offQty);
    const perUnitSale = Number((totalSale / safeQty).toFixed(3));
    return { baseCost, markupAmt, totalSale, perUnitSale, profit: markupAmt + Math.max(0, offDesignCost) };
  }, [offPaperCost, offPlateCost, offPrintCost, offFinishCost, offProfitPct, offDesignCost, offQty]);

  const startNewJob = (prefillService?: PrintingServiceItem) => {
    setEditingJobId(null);
    setDraftJobNo(createNextJobNo(config.jobPrefix, jobs));
    setDraftDate(todayStr());
    setDraftCustomerId('');
    setDraftCustomerName('');
    setDraftCustomerPhone('');
    setDraftPriority('Normal');
    setDraftStage('design_pending');
    setDraftProofStatus('Not Started');
    setDraftDesigner(config.designers[0] || '');
    setDraftOperator(config.pressOperators[0] || '');
    setDraftMachine(config.machines[0] || '');
    setDraftFinishingList([]);
    setDraftArtworkNotes('');
    setDraftFinishingFee(0);
    setDraftDiscountAmt(0);
    setDraftTaxPct(config.taxPct || 0);
    setDraftAdvancePaid(0);

    if (prefillService) {
      applyServicePreset(prefillService);
    } else {
      setDraftServiceId('');
      setDraftServiceName('');
      setDraftCategory('Graphic Design');
      setDraftPricingUnit('per_piece');
      setDraftSizeSpec('');
      setDraftDimUnit('ft');
      setDraftWidthFt(4);
      setDraftHeightFt(3);
      setDraftQty(1);
      setDraftPaperMedia(config.paperStocks[0] || '');
      setDraftPaperGsm('');
      setDraftPrintSides('Both Sides (4+4)');
      setDraftUnitRate(0);
      setDraftDesignFee(config.defaultDesignFee || 0);
      setDraftMaterialCost(0);
      setDraftDueDate(offsetDaysStr(config.defaultTurnaroundDays || 2));
    }
    setActiveTab('new_job');
  };

  const applyServicePreset = (svc: PrintingServiceItem) => {
    setDraftServiceId(svc.id);
    setDraftServiceName(svc.name);
    setDraftCategory(svc.category);
    setDraftPricingUnit(svc.pricingUnit);
    setDraftSizeSpec(svc.defaultSize || '');
    setDraftDimUnit('ft');
    setDraftPaperMedia(svc.defaultPaper || config.paperStocks[0] || '');
    setDraftPaperGsm(extractPaperGsm(svc.defaultPaper));
    setDraftUnitRate(svc.unitPrice);
    setDraftDesignFee(svc.defaultDesignFee ?? config.defaultDesignFee ?? 0);
    setDraftDueDate(offsetDaysStr(svc.estDays || config.defaultTurnaroundDays || 2));
    if (svc.category === 'Graphic Design') {
      setDraftPrintSides('Design / Softcopy Only');
      setDraftStage('design_pending');
    } else {
      setDraftPrintSides(svc.pricingUnit === 'per_sqft' ? 'Single Side (4+0)' : 'Both Sides (4+4)');
    }
    const baseEstQty = svc.pricingUnit === 'per_sqft' ? Math.max(1, draftDimWidthFt * draftDimHeightFt * draftQty) : Math.max(1, draftQty);
    setDraftMaterialCost(Number((svc.costPrice * baseEstQty).toFixed(2)));
  };

  const loadJobForEdit = (job: PrintingJobOrder) => {
    const unit: DimUnit = job.dimensionUnit || 'ft';
    setEditingJobId(job.id);
    setDraftJobNo(job.jobNo);
    setDraftDate(job.date);
    setDraftDueDate(job.dueDate);
    setDraftCustomerId(job.customerId || '');
    setDraftCustomerName(job.customerName);
    setDraftCustomerPhone(job.customerPhone || '');
    setDraftServiceId(job.serviceId || '');
    setDraftServiceName(job.serviceName);
    setDraftCategory(job.category);
    setDraftPricingUnit(job.pricingUnit);
    setDraftPriority(job.priority);
    setDraftStage(job.stage);
    setDraftProofStatus(job.proofStatus);
    setDraftDesigner(job.designerName || config.designers[0] || '');
    setDraftOperator(job.operatorName || config.pressOperators[0] || '');
    setDraftMachine(job.machineName || config.machines[0] || '');
    setDraftSizeSpec(job.sizeSpec);
    setDraftDimUnit(unit);
    setDraftWidthFt(fromFeet(job.widthFt || 4, unit));
    setDraftHeightFt(fromFeet(job.heightFt || 3, unit));
    setDraftQty(job.qty || 1);
    setDraftPaperMedia(job.paperMedia);
    setDraftPaperGsm(job.paperGsm || extractPaperGsm(job.paperMedia));
    setDraftPrintSides(job.printSides);
    setDraftFinishingList(job.finishingList || []);
    setDraftArtworkNotes(job.artworkNotes || '');
    setDraftUnitRate(job.unitRate);
    setDraftDesignFee(job.designFee);
    setDraftFinishingFee(job.finishingFee);
    setDraftDiscountAmt(job.discountAmt);
    setDraftTaxPct(job.taxPct);
    setDraftMaterialCost(job.materialCost);
    setDraftAdvancePaid(job.advancePaid);
    setActiveTab('new_job');
  };

  const handleSaveJob = (andIssueInvoice = false) => {
    if (!draftServiceName.trim()) {
      flashNotice('Please enter or select a Printing / Graphic service name.');
      return;
    }
    if (!draftCustomerName.trim()) {
      flashNotice('Please enter Customer / Client name.');
      return;
    }

    const existing = editingJobId ? jobs.find((j) => j.id === editingJobId) : undefined;
    const dimLabel =
      draftDimUnit === 'ft'
        ? `${draftWidthFt}ft × ${draftHeightFt}ft (${draftSqFt} Sq.Ft)`
        : `${draftWidthFt}${draftDimUnit} × ${draftHeightFt}${draftDimUnit} (${draftDimWidthFt.toFixed(2)}ft × ${draftDimHeightFt.toFixed(2)}ft = ${draftSqFt} Sq.Ft)`;

    const jobRecord: PrintingJobOrder = {
      id: existing?.id || uid(),
      jobNo: draftJobNo.trim() || createNextJobNo(config.jobPrefix, jobs),
      date: draftDate || todayStr(),
      dueDate: draftDueDate || todayStr(),
      createdAt: existing?.createdAt || nowTimeStr(),
      customerId: draftCustomerId || undefined,
      customerName: draftCustomerName.trim(),
      customerPhone: draftCustomerPhone.trim() || undefined,
      serviceId: draftServiceId || undefined,
      serviceName: draftServiceName.trim(),
      category: draftCategory,
      pricingUnit: draftPricingUnit,
      priority: draftPriority,
      stage: draftStage,
      proofStatus: draftProofStatus,
      designerName: draftDesigner || undefined,
      operatorName: draftOperator || undefined,
      machineName: draftMachine || undefined,
      sizeSpec:
        draftPricingUnit === 'per_sqft'
          ? `${dimLabel}${draftSizeSpec ? ` · ${draftSizeSpec}` : ''}`
          : draftSizeSpec.trim() || 'Standard',
      dimensionUnit: draftPricingUnit === 'per_sqft' ? draftDimUnit : undefined,
      widthFt: draftPricingUnit === 'per_sqft' ? Number(draftDimWidthFt.toFixed(3)) : undefined,
      heightFt: draftPricingUnit === 'per_sqft' ? Number(draftDimHeightFt.toFixed(3)) : undefined,
      totalSqFt: draftPricingUnit === 'per_sqft' ? draftSqFt : undefined,
      qty: Math.max(1, draftQty),
      paperMedia: draftPaperMedia || 'Standard Media',
      paperGsm: draftPaperGsm.trim() || undefined,
      printSides: draftPrintSides,
      finishingList: draftFinishingList,
      artworkNotes: draftArtworkNotes.trim() || undefined,
      unitRate: Number(draftUnitRate) || 0,
      designFee: Number(draftDesignFee) || 0,
      finishingFee: Number(draftFinishingFee) || 0,
      discountAmt: Number(draftDiscountAmt) || 0,
      taxPct: Number(draftTaxPct) || 0,
      taxAmt: draftTaxAmt,
      grandTotal: draftGrandTotal,
      materialCost: Number(draftMaterialCost) || 0,
      advancePaid: Math.min(draftGrandTotal, Math.max(0, Number(draftAdvancePaid) || 0)),
      linkedInvoiceId: existing?.linkedInvoiceId,
      linkedInvNo: existing?.linkedInvNo,
    };

    if (andIssueInvoice) {
      const inv = createInvoiceFromJob(jobRecord);
      jobRecord.linkedInvoiceId = inv.id;
      jobRecord.linkedInvNo = inv.invNo;
    }

    onUpdateBiz((b) => {
      const cur = b.printingJobs || [];
      const next = existing
        ? cur.map((j) => (j.id === jobRecord.id ? jobRecord : j))
        : [jobRecord, ...cur];
      return { ...b, printingJobs: next };
    });

    if (andIssueInvoice) {
      flashNotice(`Job ${jobRecord.jobNo} saved & Sale Invoice created!`);
    } else {
      flashNotice(`Job ${jobRecord.jobNo} saved successfully.`);
    }
    setActiveTab('jobs');
  };

  const createInvoiceFromJob = (job: PrintingJobOrder): InvoiceRecord => {
    const firm = getDefaultFirm(biz);
    const invNo = getNextFormattedInvoiceNo(biz, 'sale');
    const lines: InvoiceLine[] = [];

    const printQty =
      job.pricingUnit === 'per_sqft'
        ? Math.max(1, job.totalSqFt || 1)
        : job.pricingUnit === 'flat_fee'
          ? 1
          : Math.max(1, job.qty || 1);

    const baseLineTotal =
      job.pricingUnit === 'per_sqft'
        ? (job.totalSqFt || 1) * job.unitRate
        : job.pricingUnit === 'flat_fee'
          ? job.unitRate
          : job.qty * job.unitRate;

    lines.push({
      itemId: job.serviceId || `print_${job.id}`,
      name: `${job.serviceName} [${job.sizeSpec} · ${job.paperMedia}${job.paperGsm ? ` · ${job.paperGsm}` : ''}]`,
      qty: printQty,
      unit: job.pricingUnit === 'per_sqft' ? 'Sq.Ft' : job.pricingUnit === 'per_pack' ? 'Pack' : 'Pcs',
      price: job.unitRate,
      taxRate: job.taxPct || 0,
      discAmt: 0,
      total: Number(baseLineTotal.toFixed(2)),
    });

    if (job.designFee > 0) {
      lines.push({
        itemId: `design_${job.id}`,
        name: `Graphic Design & Artwork Charges (${job.jobNo})`,
        qty: 1,
        unit: 'Job',
        price: job.designFee,
        taxRate: job.taxPct || 0,
        discAmt: 0,
        total: job.designFee,
      });
    }

    if (job.finishingFee > 0) {
      lines.push({
        itemId: `finish_${job.id}`,
        name: `Finishing / Lamination / Binding (${job.finishingList.join(', ') || 'Post-Press'})`,
        qty: 1,
        unit: 'Job',
        price: job.finishingFee,
        taxRate: job.taxPct || 0,
        discAmt: 0,
        total: job.finishingFee,
      });
    }

    const subtotal = lines.reduce((s, it) => s + it.total, 0);
    const paid = Math.min(job.grandTotal, job.advancePaid || 0);
    const status = computeDocumentPaymentStatus(job.grandTotal, paid, undefined, false) as
      | 'Paid'
      | 'Partial'
      | 'Unpaid';

    const inv: InvoiceRecord = {
      id: uid(),
      invNo,
      type: 'sale',
      businessUnit: 'Printing Press',
      date: todayStr(),
      time: nowTimeStr(),
      dueDate: job.dueDate,
      partyId: job.customerId || '',
      partyName: job.customerName,
      phone: job.customerPhone,
      firmId: firm.id,
      firmName: firm.name,
      lines,
      subtotal,
      discount: job.discountAmt,
      tax: job.taxAmt,
      grandTotal: job.grandTotal,
      paidAmount: paid,
      payMode: status === 'Paid' ? 'cash' : 'credit',
      status,
      notes: `Printing Press Job ${job.jobNo} · ${job.category} · Sides: ${job.printSides}`,
    };

    onSaveInvoice(inv, false, false);
    onPrintInvoice(inv, 'Sale Invoice', false);
    return inv;
  };

  const issueInvoiceForExistingJob = (job: PrintingJobOrder) => {
    if (job.linkedInvoiceId) {
      const existingInv = biz.invoices.find((i) => i.id === job.linkedInvoiceId);
      if (existingInv) {
        onPrintInvoice(existingInv, 'Sale Invoice', false);
        return;
      }
    }
    const inv = createInvoiceFromJob(job);
    onUpdateBiz((b) => ({
      ...b,
      printingJobs: (b.printingJobs || []).map((j) =>
        j.id === job.id ? { ...j, linkedInvoiceId: inv.id, linkedInvNo: inv.invNo } : j
      ),
    }));
    flashNotice(`Sale Invoice ${inv.invNo} issued for ${job.jobNo}!`);
  };

  const updateJobStage = (jobId: string, nextStage: PrintingJobStage) => {
    onUpdateBiz((b) => ({
      ...b,
      printingJobs: (b.printingJobs || []).map((j) =>
        j.id === jobId
          ? {
              ...j,
              stage: nextStage,
              proofStatus:
                nextStage === 'proof_sent'
                  ? 'Proof Sent'
                  : nextStage === 'proof_approved' ||
                      nextStage === 'printing' ||
                      nextStage === 'finishing' ||
                      nextStage === 'ready' ||
                      nextStage === 'delivered'
                    ? 'Approved'
                    : j.proofStatus,
            }
          : j
      ),
    }));
  };

  const deleteJob = (jobId: string) => {
    onUpdateBiz((b) => ({
      ...b,
      printingJobs: (b.printingJobs || []).filter((j) => j.id !== jobId),
    }));
    flashNotice('Job removed.');
  };

  // Services CRUD
  const openServiceModal = (svc?: PrintingServiceItem) => {
    if (svc) {
      setEditingServiceId(svc.id);
      setServiceForm({
        name: svc.name,
        code: svc.code || '',
        category: svc.category,
        pricingUnit: svc.pricingUnit,
        defaultSize: svc.defaultSize || '',
        defaultPaper: svc.defaultPaper || config.paperStocks[0] || '',
        unitPrice: svc.unitPrice,
        costPrice: svc.costPrice,
        defaultDesignFee: svc.defaultDesignFee || 0,
        estDays: svc.estDays || 2,
        active: svc.active,
        description: svc.description || '',
      });
    } else {
      setEditingServiceId(null);
      setServiceForm({
        name: '',
        code: `PR-${services.length + 1}`,
        category: 'Offset Printing',
        pricingUnit: 'per_piece',
        defaultSize: '',
        defaultPaper: config.paperStocks[0] || '',
        unitPrice: 0,
        costPrice: 0,
        defaultDesignFee: config.defaultDesignFee || 0,
        estDays: config.defaultTurnaroundDays || 2,
        active: true,
        description: '',
      });
    }
    setServiceModalOpen(true);
  };

  const saveServiceModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceForm.name.trim()) return;
    const item: PrintingServiceItem = {
      id: editingServiceId || uid(),
      name: serviceForm.name.trim(),
      code: serviceForm.code.trim() || undefined,
      category: serviceForm.category,
      pricingUnit: serviceForm.pricingUnit,
      defaultSize: serviceForm.defaultSize.trim() || undefined,
      defaultPaper: serviceForm.defaultPaper.trim() || undefined,
      unitPrice: Number(serviceForm.unitPrice) || 0,
      costPrice: Number(serviceForm.costPrice) || 0,
      defaultDesignFee: Number(serviceForm.defaultDesignFee) || 0,
      estDays: Number(serviceForm.estDays) || 1,
      active: serviceForm.active,
      description: serviceForm.description.trim() || undefined,
    };

    onUpdateBiz((b) => {
      const cur = b.printingServices && b.printingServices.length > 0 ? b.printingServices : services;
      const next = editingServiceId
        ? cur.map((s) => (s.id === item.id ? item : s))
        : [item, ...cur];
      return { ...b, printingServices: next };
    });
    setServiceModalOpen(false);
    flashNotice(`Service "${item.name}" saved.`);
  };

  // Filtered Jobs
  const visibleJobs = useMemo(() => {
    const q = jobSearch.trim().toLowerCase();
    return jobs.filter((j) => {
      if (jobCategoryFilter !== 'All' && j.category !== jobCategoryFilter) return false;
      if (jobStageFilter === 'active') {
        if (j.stage === 'delivered' || j.stage === 'cancelled') return false;
      } else if (jobStageFilter !== 'all' && j.stage !== jobStageFilter) {
        return false;
      }
      if (!q) return true;
      return (
        j.jobNo.toLowerCase().includes(q) ||
        j.customerName.toLowerCase().includes(q) ||
        j.serviceName.toLowerCase().includes(q) ||
        (j.designerName || '').toLowerCase().includes(q) ||
        (j.customerPhone || '').includes(q)
      );
    });
  }, [jobs, jobSearch, jobCategoryFilter, jobStageFilter]);

  const dashboardMetrics = useMemo(() => {
    const activeJobs = jobs.filter((j) => j.stage !== 'delivered' && j.stage !== 'cancelled');
    const readyJobs = jobs.filter((j) => j.stage === 'ready');
    const inPress = jobs.filter((j) => j.stage === 'printing' || j.stage === 'finishing');
    const totalSales = jobs
      .filter((j) => j.stage !== 'cancelled')
      .reduce((s, j) => s + j.grandTotal, 0);
    const totalReceivable = jobs
      .filter((j) => j.stage !== 'cancelled')
      .reduce((s, j) => s + Math.max(0, j.grandTotal - j.advancePaid), 0);
    const totalProfit = jobs
      .filter((j) => j.stage !== 'cancelled')
      .reduce((s, j) => s + (j.grandTotal - j.taxAmt - j.materialCost), 0);
    return {
      activeCount: activeJobs.length,
      readyCount: readyJobs.length,
      inPressCount: inPress.length,
      totalSales,
      totalReceivable,
      totalProfit,
    };
  }, [jobs]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<PrintingCategory, { count: number; revenue: number; profit: number }>();
    for (const cat of PRINTING_CATEGORIES) {
      map.set(cat, { count: 0, revenue: 0, profit: 0 });
    }
    for (const j of jobs) {
      if (j.stage === 'cancelled') continue;
      const cur = map.get(j.category) || { count: 0, revenue: 0, profit: 0 };
      cur.count += 1;
      cur.revenue += j.grandTotal;
      cur.profit += j.grandTotal - j.taxAmt - j.materialCost;
      map.set(j.category, cur);
    }
    return Array.from(map.entries());
  }, [jobs]);

  const filteredPickerServices = useMemo(() => {
    const q = servicePickerSearch.trim().toLowerCase();
    return services.filter((s) => {
      if (!s.active) return false;
      if (servicePickerCategory !== 'All' && s.category !== servicePickerCategory) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        (s.code || '').toLowerCase().includes(q)
      );
    });
  }, [services, servicePickerSearch, servicePickerCategory]);

  const convertFlexCalcToJob = () => {
    startNewJob();
    const sizeText =
      flexDimUnit === 'ft'
        ? `${flexCalcResult.wFt.toFixed(1)}×${flexCalcResult.hFt.toFixed(1)} ft`
        : `${flexW}×${flexH} ${flexDimUnit}`;
    setDraftServiceName(`${flexMediaName} Print (${sizeText})`);
    setDraftCategory('Large Format & Flex');
    setDraftPricingUnit('per_sqft');
    setDraftDimUnit(flexDimUnit);
    setDraftWidthFt(flexW);
    setDraftHeightFt(flexH);
    setDraftQty(flexQty);
    setDraftPaperMedia(flexMediaName);
    setDraftPaperGsm(extractPaperGsm(flexMediaName));
    setDraftPrintSides('Single Side (4+0)');
    setDraftUnitRate(flexRateSqFt);
    setDraftFinishingFee(flexFinishingExtra);
    setDraftDesignFee(flexDesignExtra);
    setDraftMaterialCost(flexCalcResult.totalCost);
    setActiveTab('new_job');
    flashNotice('Flex estimate loaded into New Job Order!');
  };

  const convertOffsetCalcToJob = () => {
    startNewJob();
    setDraftServiceName(offJobTitle.trim() || 'Offset Printing Job');
    setDraftCategory('Offset Printing');
    setDraftPricingUnit('per_piece');
    setDraftDimUnit('ft');
    setDraftQty(Math.max(1, offQty));
    setDraftSizeSpec(offPaperSize.trim() || 'Standard');
    setDraftPaperMedia(offPaperStock || config.paperStocks[0] || '');
    setDraftPaperGsm(offPaperGsm.trim());
    setDraftUnitRate(Number(((offsetCalcResult.totalSale - offDesignCost) / Math.max(1, offQty)).toFixed(3)));
    setDraftDesignFee(offDesignCost);
    setDraftMaterialCost(offsetCalcResult.baseCost);
    setActiveTab('new_job');
    flashNotice('Offset estimate loaded into New Job Order!');
  };

  return (
    <div className="space-y-4">
      {/* Module Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Printer className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>Printing Press &amp; Graphic Design Studio</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 font-mono-num">
            <span>
              Active Jobs: <strong className="text-slate-900">{dashboardMetrics.activeCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              In Press / Finishing: <strong className="text-amber-700">{dashboardMetrics.inPressCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Ready Pickup: <strong className="text-emerald-700">{dashboardMetrics.readyCount}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Receivable: <strong className="text-rose-700">{formatCurrency(biz.currency, dashboardMetrics.totalReceivable)}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('calculator')}
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Calculator className="w-3.5 h-3.5 text-emerald-700" />
            Flex / Offset Calculator
          </button>
          <button
            type="button"
            onClick={() => startNewJob()}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Print / Design Job
          </button>
          {onOpenReports && (
            <button
              type="button"
              onClick={() => onOpenReports('printing_report')}
              className="px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Reports &amp; P&amp;L
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Printing Press Settings"
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer shrink-0"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-700 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 w-fit">
        {(
          [
            { id: 'jobs', label: `Jobs & Production (${jobs.length})`, icon: <Layers className="w-3.5 h-3.5" /> },
            { id: 'new_job', label: editingJobId ? `Edit Job (${draftJobNo})` : 'New Job Order', icon: <Palette className="w-3.5 h-3.5" /> },
            { id: 'calculator', label: 'Rate Estimator', icon: <Ruler className="w-3.5 h-3.5" /> },
            { id: 'services', label: `Services & Rates (${services.length})`, icon: <FileText className="w-3.5 h-3.5" /> },
            { id: 'report', label: 'Press Reports', icon: <Clock className="w-3.5 h-3.5" /> },
          ] as { id: PrintingTab; label: string; icon: React.ReactNode }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              if (tab.id === 'new_job' && !editingJobId && !draftJobNo) {
                startNewJob();
              } else {
                setActiveTab(tab.id);
              }
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'bg-white text-emerald-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* =================================================================
          TAB 1: JOBS & PRODUCTION BOARD
         ================================================================= */}
      {activeTab === 'jobs' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={jobSearch}
                  onChange={(e) => setJobSearch(e.target.value)}
                  placeholder="Search Job #, Client, Service, Designer..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <select
                value={jobCategoryFilter}
                onChange={(e) => setJobCategoryFilter(e.target.value as 'All' | PrintingCategory)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
              >
                <option value="All">All Categories</option>
                {PRINTING_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'active', label: 'Active' },
                    { id: 'design_pending', label: 'Design' },
                    { id: 'proof_sent', label: 'Proof' },
                    { id: 'printing', label: 'Printing' },
                    { id: 'finishing', label: 'Finishing' },
                    { id: 'ready', label: 'Ready' },
                    { id: 'delivered', label: 'Delivered' },
                    { id: 'all', label: 'All' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setJobStageFilter(st.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                      jobStageFilter === st.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setJobViewMode('board')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                    jobViewMode === 'board' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <LayoutGrid className="w-3 h-3" />
                  Board
                </button>
                <button
                  type="button"
                  onClick={() => setJobViewMode('table')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                    jobViewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <List className="w-3 h-3" />
                  Sheet
                </button>
              </div>
            </div>
          </div>

          {visibleJobs.length === 0 ? (
            <div className="py-14 text-center space-y-3">
              <Palette className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="text-sm font-bold text-slate-800">
                No Printing / Graphic Jobs in This View
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Logo design, visiting cards, PanaFlex banners, bill books, brochures, ya packaging box ka naya job order create karein.
              </p>
              <button
                type="button"
                onClick={() => startNewJob()}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Create First Print / Design Job
              </button>
            </div>
          ) : jobViewMode === 'board' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {visibleJobs.map((job) => {
                const stMeta = PRINTING_STAGES.find((s) => s.id === job.stage) || PRINTING_STAGES[0];
                const bal = Math.max(0, job.grandTotal - job.advancePaid);
                const nextStageIndex = PRINTING_STAGES.findIndex((s) => s.id === job.stage) + 1;
                const nextStage =
                  nextStageIndex > 0 && nextStageIndex < PRINTING_STAGES.length - 1
                    ? PRINTING_STAGES[nextStageIndex]
                    : null;

                return (
                  <div
                    key={job.id}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                      job.priority === 'Urgent'
                        ? 'border-rose-300 bg-rose-50/20'
                        : job.stage === 'ready'
                          ? 'border-emerald-300 bg-emerald-50/30'
                          : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                        <div>
                          <div className="text-xs font-bold text-slate-900 font-mono-num flex items-center gap-1.5">
                            <span>{job.jobNo}</span>
                            <span>·</span>
                            <span className="font-sans text-slate-800">{job.customerName}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {job.category} · Due: <strong className="font-mono-num">{job.dueDate}</strong>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-bold uppercase flex items-center gap-1 ${
                            stMeta.tone === 'emerald'
                              ? 'text-emerald-700'
                              : stMeta.tone === 'amber'
                                ? 'text-amber-700'
                                : stMeta.tone === 'rose'
                                  ? 'text-rose-700'
                                  : 'text-sky-700'
                          }`}
                        >
                          {job.priority === 'Urgent' && <Flame className="w-3 h-3 text-rose-600" />}
                          {stMeta.short}
                        </span>
                      </div>

                      <div>
                        <div className="text-sm font-bold text-slate-900">{job.serviceName}</div>
                        <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                          <div>
                            Qty: <strong className="font-mono-num">{job.qty}</strong> · Size: <strong>{job.sizeSpec}</strong>
                          </div>
                          <div>
                            Media: {job.paperMedia}
                            {job.paperGsm ? ` (${job.paperGsm})` : ''} · {job.printSides}
                          </div>
                          {job.finishingList.length > 0 && (
                            <div className="text-[11px] text-slate-500">
                              Finishing: {job.finishingList.join(', ')}
                            </div>
                          )}
                          {(job.designerName || job.machineName) && (
                            <div className="text-[11px] text-slate-500">
                              {job.designerName ? `Designer: ${job.designerName}` : ''}
                              {job.designerName && job.machineName ? ' · ' : ''}
                              {job.machineName || ''}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-mono-num">
                        <div>
                          <span className="text-slate-500">Total: </span>
                          <strong className="text-slate-900">{formatCurrency(biz.currency, job.grandTotal)}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Bal: </span>
                          <strong className={bal > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                            {formatCurrency(biz.currency, bal)}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                      {nextStage && (
                        <button
                          type="button"
                          onClick={() => updateJobStage(job.id, nextStage.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Move → {nextStage.short}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPrintJobPreview(job)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                        Job Card
                      </button>
                      <button
                        type="button"
                        onClick={() => issueInvoiceForExistingJob(job)}
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {job.linkedInvNo ? `Inv: ${job.linkedInvNo}` : 'Create Invoice'}
                      </button>
                      {job.customerPhone && (
                        <a
                          href={buildWhatsAppChatUrl(
                            job.customerPhone,
                            `Assalam-o-Alaikum ${job.customerName}, aap ka order ${job.jobNo} (${job.serviceName}) status: ${stMeta.label}. Total: ${formatCurrency(biz.currency, job.grandTotal)}, Balance: ${formatCurrency(biz.currency, bal)}.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-emerald-50 text-emerald-700"
                          title="Send WhatsApp Status"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => loadJobForEdit(job)}
                        title="Edit Job"
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer ml-auto"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteJob(job.id)}
                        title="Delete Job"
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Job #</th>
                    <th className="py-2.5 px-3 font-semibold">Client</th>
                    <th className="py-2.5 px-3 font-semibold">Service &amp; Specs</th>
                    <th className="py-2.5 px-3 font-semibold">Designer / Press</th>
                    <th className="py-2.5 px-3 font-semibold">Stage</th>
                    <th className="py-2.5 px-3 font-semibold">Due</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Total</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Balance</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleJobs.map((job) => {
                    const bal = Math.max(0, job.grandTotal - job.advancePaid);
                    return (
                      <tr key={job.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">
                          {job.jobNo}
                          {job.priority === 'Urgent' && (
                            <div className="text-[10px] text-rose-600 font-sans">URGENT</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{job.customerName}</div>
                          {job.customerPhone && (
                            <div className="text-[11px] text-slate-500 font-mono-num">{job.customerPhone}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{job.serviceName}</div>
                          <div className="text-[11px] text-slate-500">
                            {job.qty}× · {job.sizeSpec} · {job.paperMedia}
                            {job.paperGsm ? ` (${job.paperGsm})` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          <div>{job.designerName || '-'}</div>
                          <div className="text-[11px] text-slate-400">{job.machineName || ''}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            value={job.stage}
                            onChange={(e) => updateJobStage(job.id, e.target.value as PrintingJobStage)}
                            className="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold"
                          >
                            {PRINTING_STAGES.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-600">{job.dueDate}</td>
                        <td className="py-2.5 px-3 font-mono-num font-bold text-right text-slate-900">
                          {formatCurrency(biz.currency, job.grandTotal)}
                        </td>
                        <td className={`py-2.5 px-3 font-mono-num font-bold text-right ${bal > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                          {formatCurrency(biz.currency, bal)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setPrintJobPreview(job)}
                              className="px-2 py-1 rounded border border-slate-300 text-[11px] font-semibold text-slate-700 cursor-pointer"
                            >
                              Card
                            </button>
                            <button
                              type="button"
                              onClick={() => issueInvoiceForExistingJob(job)}
                              className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {job.linkedInvNo ? job.linkedInvNo : 'Invoice'}
                            </button>
                            <button
                              type="button"
                              onClick={() => loadJobForEdit(job)}
                              className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          TAB 2: NEW / EDIT PRINT & GRAPHIC JOB ORDER
         ================================================================= */}
      {activeTab === 'new_job' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Service Catalog Quick Pick */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Quick Select Service (Click to Fill)
              </h3>
              <span className="text-[11px] text-slate-500 font-mono-num">
                {filteredPickerServices.length} Services
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={servicePickerSearch}
                onChange={(e) => setServicePickerSearch(e.target.value)}
                placeholder="Search Logo, Flex, Cards, Bill Book, Box..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['All', ...PRINTING_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setServicePickerCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    servicePickerCategory === cat
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2 max-h-[540px] overflow-y-auto pr-1">
              {filteredPickerServices.map((svc) => {
                const selected = draftServiceId === svc.id;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => applyServicePreset(svc)}
                    className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                      selected
                        ? 'border-emerald-600 bg-emerald-50/50'
                        : 'border-slate-200 hover:border-emerald-300 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-slate-900">{svc.name}</div>
                      <span className="text-xs font-bold font-mono-num text-emerald-700 shrink-0">
                        {formatCurrency(biz.currency, svc.unitPrice)}
                        {svc.pricingUnit === 'per_sqft'
                          ? '/SqFt'
                          : svc.pricingUnit === 'per_pack'
                            ? '/Pack'
                            : svc.pricingUnit === 'flat_fee'
                              ? ' Flat'
                              : '/Pc'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {svc.category} · {svc.defaultSize || 'Custom'} · {svc.defaultPaper || ''}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Job Specifications & Billing Ticket */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingJobId ? `Edit Print Job · ${draftJobNo}` : `Job Work Order · ${draftJobNo || createNextJobNo(config.jobPrefix, jobs)}`}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Fill client, dimensions / quantity, paper stock, finishing &amp; advance payment.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDraftPriority((p) => (p === 'Normal' ? 'Urgent' : 'Normal'))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                    draftPriority === 'Urgent'
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'bg-white border-slate-300 text-slate-700'
                  }`}
                >
                  {draftPriority === 'Urgent' ? 'URGENT JOB' : 'Normal Priority'}
                </button>
              </div>
            </div>

            {/* Client & Schedule */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Customer / Client *
                </label>
                <input
                  type="text"
                  list="print-party-list"
                  value={draftCustomerName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraftCustomerName(val);
                    const match = biz.parties.find(
                      (p) => p.name.toLowerCase() === val.trim().toLowerCase()
                    );
                    if (match) {
                      setDraftCustomerId(match.id);
                      if (match.phone) setDraftCustomerPhone(match.phone);
                    } else {
                      setDraftCustomerId('');
                    }
                  }}
                  placeholder="Client / Shop / Agency Name"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
                <datalist id="print-party-list">
                  {biz.parties
                    .filter((p) => p.type !== 'supplier')
                    .map((p) => (
                      <option key={p.id} value={p.name} />
                    ))}
                </datalist>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Phone / WhatsApp
                </label>
                <input
                  type="text"
                  value={draftCustomerPhone}
                  onChange={(e) => setDraftCustomerPhone(e.target.value)}
                  placeholder="0300-1234567"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Delivery Due Date
                </label>
                <input
                  type="date"
                  value={draftDueDate}
                  onChange={(e) => setDraftDueDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
            </div>

            {/* Service & Category */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Printing / Graphic Service Title *
                </label>
                <input
                  type="text"
                  value={draftServiceName}
                  onChange={(e) => setDraftServiceName(e.target.value)}
                  placeholder="e.g. 10x4 PanaFlex Banner / 1000 Visiting Cards"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Service Category
                </label>
                <select
                  value={draftCategory}
                  onChange={(e) => setDraftCategory(e.target.value as PrintingCategory)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {PRINTING_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Pricing Mode + Dimensions / Qty + Rate */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Pricing Basis
                  </label>
                  <select
                    value={draftPricingUnit}
                    onChange={(e) => setDraftPricingUnit(e.target.value as PrintingPricingUnit)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    <option value="per_piece">Per Piece</option>
                    <option value="per_sqft">Per Sq.Ft (Flex/Board)</option>
                    <option value="per_pack">Per Pack / Set</option>
                    <option value="flat_fee">Flat Design Fee</option>
                  </select>
                </div>

                {draftPricingUnit === 'per_sqft' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Dimension Unit
                      </label>
                      <select
                        value={draftDimUnit}
                        onChange={(e) => setDraftDimUnit(e.target.value as DimUnit)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      >
                        <option value="ft">Feet (ft)</option>
                        <option value="in">Inches (in)</option>
                        <option value="m">Meter (m)</option>
                        <option value="cm">Centimeter (cm)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Width ({draftDimUnit})
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min={0.1}
                        value={draftWidthFt}
                        onChange={(e) => setDraftWidthFt(Number(e.target.value) || 0)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Height ({draftDimUnit})
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min={0.1}
                        value={draftHeightFt}
                        onChange={(e) => setDraftHeightFt(Number(e.target.value) || 0)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono-num"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Quantity ({draftPricingUnit === 'per_pack' ? 'Packs' : 'Pcs'})
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={draftQty}
                    onChange={(e) => setDraftQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono-num"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Rate ({draftPricingUnit === 'per_sqft' ? 'Per SqFt' : draftPricingUnit === 'flat_fee' ? 'Flat' : 'Unit'})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={draftUnitRate}
                    onChange={(e) => setDraftUnitRate(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono-num"
                  />
                </div>
              </div>

              {draftPricingUnit === 'per_sqft' && (
                <div className="text-xs text-emerald-800 font-semibold font-mono-num">
                  Auto Area Calculation: {draftWidthFt}{draftDimUnit} × {draftHeightFt}{draftDimUnit}
                  {draftDimUnit !== 'ft' ? ` (${draftDimWidthFt.toFixed(2)}ft × ${draftDimHeightFt.toFixed(2)}ft)` : ''} × {draftQty} = {draftSqFt} Sq.Ft ({draftSqMeters} Sq.m) → Base Print Cost: {formatCurrency(biz.currency, draftBasePrintAmt)}
                </div>
              )}
            </div>

            {/* Paper Stock, Paper GM, Size Spec, Print Sides */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Size Specification
                </label>
                <input
                  type="text"
                  value={draftSizeSpec}
                  onChange={(e) => setDraftSizeSpec(e.target.value)}
                  placeholder="A4 / 3.5x2 / Custom"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Paper / Flex / Vinyl Stock
                </label>
                <select
                  value={draftPaperMedia}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraftPaperMedia(val);
                    const extracted = extractPaperGsm(val);
                    if (extracted && !draftPaperGsm) setDraftPaperGsm(extracted);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {config.paperStocks.map((ps) => (
                    <option key={ps} value={ps}>
                      {ps}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Paper GM (GSM Weight)
                </label>
                <input
                  type="text"
                  list="printing-paper-gsm-options"
                  value={draftPaperGsm}
                  onChange={(e) => setDraftPaperGsm(e.target.value)}
                  placeholder="e.g. 80 gm / 135 gm / 300 gm"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono-num"
                />
                <datalist id="printing-paper-gsm-options">
                  {PAPER_GSM_OPTIONS.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Print Sides / Color Mode
                </label>
                <select
                  value={draftPrintSides}
                  onChange={(e) => setDraftPrintSides(e.target.value as PrintingJobOrder['printSides'])}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  <option value="Single Side (4+0)">Single Side (4+0 Color)</option>
                  <option value="Both Sides (4+4)">Both Sides (4+4 Color)</option>
                  <option value="Black & White">Black &amp; White</option>
                  <option value="Design / Softcopy Only">Design / Softcopy Only</option>
                </select>
              </div>
            </div>

            {/* Post-Press Finishing Selection */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                Post-Press Finishing &amp; Binding
              </label>
              <div className="flex flex-wrap gap-1.5">
                {config.finishingOptions.map((fin) => {
                  const active = draftFinishingList.includes(fin);
                  return (
                    <button
                      key={fin}
                      type="button"
                      onClick={() =>
                        setDraftFinishingList((prev) =>
                          active ? prev.filter((x) => x !== fin) : [...prev, fin]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer flex items-center gap-1 ${
                        active
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                      {fin}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Staff Assignment & Production Stage */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Graphic Designer
                </label>
                <select
                  value={draftDesigner}
                  onChange={(e) => setDraftDesigner(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {config.designers.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Press Operator
                </label>
                <select
                  value={draftOperator}
                  onChange={(e) => setDraftOperator(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {config.pressOperators.map((op) => (
                    <option key={op} value={op}>
                      {op}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Machine / Unit
                </label>
                <select
                  value={draftMachine}
                  onChange={(e) => setDraftMachine(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {config.machines.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Current Stage
                </label>
                <select
                  value={draftStage}
                  onChange={(e) => setDraftStage(e.target.value as PrintingJobStage)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {PRINTING_STAGES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Artwork Notes */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Artwork / Color / File Instructions (Notes for Designer &amp; Press)
              </label>
              <input
                type="text"
                value={draftArtworkNotes}
                onChange={(e) => setDraftArtworkNotes(e.target.value)}
                placeholder="e.g. Use CMYK Black 100%, client WhatsApp logo attached, Numbering 0501-1000"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>

            {/* Financials & Profit Summary */}
            <div className="pt-3 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Design Fee</label>
                <input
                  type="number"
                  min={0}
                  value={draftDesignFee}
                  onChange={(e) => setDraftDesignFee(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Finishing Fee</label>
                <input
                  type="number"
                  min={0}
                  value={draftFinishingFee}
                  onChange={(e) => setDraftFinishingFee(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Discount</label>
                <input
                  type="number"
                  min={0}
                  value={draftDiscountAmt}
                  onChange={(e) => setDraftDiscountAmt(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Tax (%)</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={draftTaxPct}
                  onChange={(e) => setDraftTaxPct(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Material Cost</label>
                <input
                  type="number"
                  min={0}
                  value={draftMaterialCost}
                  onChange={(e) => setDraftMaterialCost(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Advance Paid</label>
                <input
                  type="number"
                  min={0}
                  value={draftAdvancePaid}
                  onChange={(e) => setDraftAdvancePaid(Number(e.target.value) || 0)}
                  className="w-full px-2 py-1.5 rounded-lg border border-emerald-400 bg-emerald-50/40 text-xs font-mono-num font-bold"
                />
              </div>
            </div>

            <div className="rounded-xl bg-slate-900 text-white p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs font-mono-num">
                <div>
                  <span className="text-slate-400">Grand Total: </span>
                  <strong className="text-base text-white">{formatCurrency(biz.currency, draftGrandTotal)}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Balance Due: </span>
                  <strong className="text-amber-300">{formatCurrency(biz.currency, draftBalanceDue)}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Est. Profit: </span>
                  <strong className="text-emerald-400">{formatCurrency(biz.currency, draftEstProfit)}</strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveJob(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-600 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Save Job Order
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveJob(true)}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  Save &amp; Create Sale Invoice
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 3: FLEX & OFFSET RATE ESTIMATOR
         ================================================================= */}
      {activeTab === 'calculator' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Printing &amp; Signage Instant Rate Estimator
              </h3>
              <p className="text-xs text-slate-500">
                Quickly calculate PanaFlex / Vinyl Sq.Ft rates or Offset sheet costing, then convert straight into a Job Order.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setCalcMode('flex')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                  calcMode === 'flex' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Flex / Vinyl (Sq.Ft)
              </button>
              <button
                type="button"
                onClick={() => setCalcMode('offset')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                  calcMode === 'offset' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Offset Press Estimator
              </button>
            </div>
          </div>

          {calcMode === 'flex' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Dimension Unit
                  </label>
                  <select
                    value={flexDimUnit}
                    onChange={(e) => setFlexDimUnit(e.target.value as DimUnit)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    <option value="ft">Feet (ft)</option>
                    <option value="in">Inches (in)</option>
                    <option value="m">Meter (m)</option>
                    <option value="cm">Centimeter (cm)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Width ({flexDimUnit})
                  </label>
                  <input
                    type="number"
                    min={0.1}
                    step="0.5"
                    value={flexW}
                    onChange={(e) => setFlexW(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Height ({flexDimUnit})
                  </label>
                  <input
                    type="number"
                    min={0.1}
                    step="0.5"
                    value={flexH}
                    onChange={(e) => setFlexH(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Quantity (Banners)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={flexQty}
                    onChange={(e) => setFlexQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Media Type
                  </label>
                  <select
                    value={flexMediaName}
                    onChange={(e) => setFlexMediaName(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    <option value="Star Flex 340gsm">Star Flex 340gsm</option>
                    <option value="China Flex Regular">China Flex Regular</option>
                    <option value="Blackout Flex 440gsm">Blackout Flex 440gsm</option>
                    <option value="Vinyl Adhesive Sticker">Vinyl Adhesive Sticker</option>
                    <option value="One-Way Vision">One-Way Vision</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Sale Rate / Sq.Ft
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={flexRateSqFt}
                    onChange={(e) => setFlexRateSqFt(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Cost / Sq.Ft
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={flexCostSqFt}
                    onChange={(e) => setFlexCostSqFt(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Eyelets / Frame Extra
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={flexFinishingExtra}
                    onChange={(e) => setFlexFinishingExtra(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Design Charges
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={flexDesignExtra}
                    onChange={(e) => setFlexDesignExtra(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl bg-slate-900 text-white p-4 space-y-3">
                <div className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Instant Flex / Vinyl Quote
                </div>
                <div className="space-y-1.5 text-xs font-mono-num border-y border-slate-800 py-3">
                  {flexDimUnit !== 'ft' && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">Input ({flexDimUnit}):</span>
                      <span>{flexW}{flexDimUnit} × {flexH}{flexDimUnit}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-400">Size (Feet):</span>
                    <span>{flexCalcResult.wFt.toFixed(2)}ft × {flexCalcResult.hFt.toFixed(2)}ft</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Total Area ({flexQty}×):</span>
                    <span className="font-bold text-white">
                      {flexCalcResult.totalSqFt} Sq.Ft ({flexCalcResult.totalSqMeters} Sq.m)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Print Amount:</span>
                    <span>{formatCurrency(biz.currency, flexCalcResult.mediaTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Design + Finishing:</span>
                    <span>{formatCurrency(biz.currency, flexDesignExtra + flexFinishingExtra)}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold pt-2 border-t border-slate-800">
                    <span>Customer Quote:</span>
                    <span className="text-emerald-400">{formatCurrency(biz.currency, flexCalcResult.totalSale)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>Estimated Profit:</span>
                    <span className="text-amber-300">{formatCurrency(biz.currency, flexCalcResult.profit)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={convertFlexCalcToJob}
                  className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  Convert Quote → New Job Order
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="col-span-2 sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Offset / Paper Printing Job Name
                  </label>
                  <input
                    type="text"
                    value={offJobTitle}
                    onChange={(e) => setOffJobTitle(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Paper Type / Stock
                  </label>
                  <select
                    value={offPaperStock}
                    onChange={(e) => {
                      const val = e.target.value;
                      setOffPaperStock(val);
                      const gsm = extractPaperGsm(val);
                      if (gsm) setOffPaperGsm(gsm);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    {config.paperStocks.map((ps) => (
                      <option key={ps} value={ps}>
                        {ps}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Paper GM (GSM)
                  </label>
                  <input
                    type="text"
                    list="offset-paper-gsm-options"
                    value={offPaperGsm}
                    onChange={(e) => setOffPaperGsm(e.target.value)}
                    placeholder="e.g. 135 gm / 300 gm"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                  <datalist id="offset-paper-gsm-options">
                    {PAPER_GSM_OPTIONS.map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Sheet / Cut Size
                  </label>
                  <input
                    type="text"
                    value={offPaperSize}
                    onChange={(e) => setOffPaperSize(e.target.value)}
                    placeholder="A4 / A5 / 18x23"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Print Quantity
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={offQty}
                    onChange={(e) => setOffQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Paper / Card Cost
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={offPaperCost}
                    onChange={(e) => setOffPaperCost(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    CTP Plates Cost
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={offPlateCost}
                    onChange={(e) => setOffPlateCost(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Printing / Press Run
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={offPrintCost}
                    onChange={(e) => setOffPrintCost(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Lamination / Binding
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={offFinishCost}
                    onChange={(e) => setOffFinishCost(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Design Fee
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={offDesignCost}
                    onChange={(e) => setOffDesignCost(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Margin Markup (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={offProfitPct}
                    onChange={(e) => setOffProfitPct(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                  />
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl bg-slate-900 text-white p-4 space-y-3">
                <div className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Offset Cost &amp; Quote Breakdown
                </div>
                <div className="space-y-1.5 text-xs font-mono-num border-y border-slate-800 py-3">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Paper &amp; GM:</span>
                    <span className="text-right font-sans">{offPaperStock}{offPaperGsm ? ` · ${offPaperGsm}` : ''}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Sheet Size:</span>
                    <span>{offPaperSize || 'Standard'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Direct Production Cost:</span>
                    <span>{formatCurrency(biz.currency, offsetCalcResult.baseCost)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Margin ({offProfitPct}%) + Design:</span>
                    <span className="text-amber-300">{formatCurrency(biz.currency, offsetCalcResult.profit)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Per Piece Rate:</span>
                    <span>{formatCurrency(biz.currency, offsetCalcResult.perUnitSale)}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold pt-2 border-t border-slate-800">
                    <span>Customer Quote ({offQty}×):</span>
                    <span className="text-emerald-400">{formatCurrency(biz.currency, offsetCalcResult.totalSale)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={convertOffsetCalcToJob}
                  className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  Convert Estimate → New Job Order
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          TAB 4: SERVICES & RATE CARD SETUP
         ================================================================= */}
      {activeTab === 'services' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={serviceSearch}
                onChange={(e) => setServiceSearch(e.target.value)}
                placeholder="Search printing / graphic service..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateBiz((b) => ({
                    ...b,
                    printingServices: createDefaultPrintingServices(b.currency),
                  }));
                  flashNotice('Starter Printing & Graphic rate card restored.');
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reset Starter Catalog
              </button>
              <button
                type="button"
                onClick={() => openServiceModal()}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Service
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Code</th>
                  <th className="py-2.5 px-3 font-semibold">Service Name</th>
                  <th className="py-2.5 px-3 font-semibold">Category</th>
                  <th className="py-2.5 px-3 font-semibold">Default Size / Paper</th>
                  <th className="py-2.5 px-3 font-semibold">Unit</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Cost</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Sale Rate</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {services
                  .filter(
                    (s) =>
                      !serviceSearch.trim() ||
                      s.name.toLowerCase().includes(serviceSearch.toLowerCase()) ||
                      s.category.toLowerCase().includes(serviceSearch.toLowerCase())
                  )
                  .map((svc) => (
                    <tr key={svc.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono-num text-slate-500">{svc.code || '-'}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{svc.name}</div>
                        {svc.description && (
                          <div className="text-[11px] text-slate-500">{svc.description}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{svc.category}</td>
                      <td className="py-2.5 px-3 text-slate-600">
                        <div>{svc.defaultSize || 'Custom'}</div>
                        <div className="text-[11px] text-slate-400">{svc.defaultPaper || ''}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {svc.pricingUnit === 'per_sqft'
                          ? 'Per Sq.Ft'
                          : svc.pricingUnit === 'per_pack'
                            ? 'Per Pack'
                            : svc.pricingUnit === 'flat_fee'
                              ? 'Flat Fee'
                              : 'Per Piece'}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-right text-slate-600">
                        {formatCurrency(biz.currency, svc.costPrice)}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num font-bold text-right text-emerald-700">
                        {formatCurrency(biz.currency, svc.unitPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startNewJob(svc)}
                            className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold cursor-pointer"
                          >
                            + Order
                          </button>
                          <button
                            type="button"
                            onClick={() => openServiceModal(svc)}
                            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateBiz((b) => ({
                                ...b,
                                printingServices: services.filter((x) => x.id !== svc.id),
                              }))
                            }
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 5: PRODUCTION & REVENUE REPORT
         ================================================================= */}
      {activeTab === 'report' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Total Printing &amp; Design Revenue</div>
              <div className="text-xl font-bold text-slate-900 font-mono-num mt-1">
                {formatCurrency(biz.currency, dashboardMetrics.totalSales)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Estimated Net Profit</div>
              <div className="text-xl font-bold text-emerald-700 font-mono-num mt-1">
                {formatCurrency(biz.currency, dashboardMetrics.totalProfit)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Pending Customer Balances</div>
              <div className="text-xl font-bold text-rose-700 font-mono-num mt-1">
                {formatCurrency(biz.currency, dashboardMetrics.totalReceivable)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Ready for Customer Pickup</div>
              <div className="text-xl font-bold text-amber-700 font-mono-num mt-1">
                {dashboardMetrics.readyCount} Jobs
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Service Category Revenue &amp; Profit Breakdown
            </h3>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Category</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Jobs Count</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Revenue</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Estimated Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {categoryBreakdown.map(([cat, stat]) => (
                    <tr key={cat}>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{cat}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right text-slate-700">{stat.count}</td>
                      <td className="py-2.5 px-3 font-mono-num font-bold text-right text-slate-900">
                        {formatCurrency(biz.currency, stat.revenue)}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num font-bold text-right text-emerald-700">
                        {formatCurrency(biz.currency, stat.profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          MODAL: PRINTABLE JOB ORDER CARD (WORK ORDER FOR DESIGNER & PRESS)
         ================================================================= */}
      {printJobPreview && (
        <div className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 no-print">
              <h3 className="text-sm font-bold text-slate-900">
                Printing Press Job Work Order
              </h3>
              <button
                type="button"
                onClick={() => setPrintJobPreview(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="border border-slate-300 rounded-lg p-4 space-y-2.5 text-xs">
              <div className="text-center border-b border-dashed border-slate-300 pb-2">
                <div className="text-sm font-bold text-slate-900">{biz.name}</div>
                <div className="text-[11px] font-semibold text-slate-600">
                  PRINTING &amp; GRAPHIC JOB CARD
                </div>
              </div>
              <div className="flex justify-between font-mono-num">
                <span><strong>Job:</strong> {printJobPreview.jobNo}</span>
                <span><strong>Due:</strong> {printJobPreview.dueDate}</span>
              </div>
              <div className="flex justify-between">
                <span><strong>Client:</strong> {printJobPreview.customerName}</span>
                <span className="font-mono-num">{printJobPreview.customerPhone || ''}</span>
              </div>
              <div className="border-t border-slate-200 pt-2 space-y-1">
                <div className="font-bold text-slate-900">{printJobPreview.serviceName}</div>
                <div>Category: {printJobPreview.category}</div>
                <div>Qty: <strong className="font-mono-num">{printJobPreview.qty}</strong> · Size: <strong>{printJobPreview.sizeSpec}</strong></div>
                <div>
                  Paper / Media: {printJobPreview.paperMedia}
                  {printJobPreview.paperGsm ? ` (${printJobPreview.paperGsm})` : ''}
                </div>
                <div>Print Sides: {printJobPreview.printSides}</div>
                {printJobPreview.finishingList.length > 0 && (
                  <div>Finishing: {printJobPreview.finishingList.join(', ')}</div>
                )}
                {printJobPreview.designerName && <div>Designer: {printJobPreview.designerName}</div>}
                {printJobPreview.machineName && <div>Press Machine: {printJobPreview.machineName}</div>}
                {printJobPreview.artworkNotes && (
                  <div className="p-2 rounded bg-slate-100 text-slate-800 mt-1">
                    <strong>Notes:</strong> {printJobPreview.artworkNotes}
                  </div>
                )}
              </div>
              <div className="border-t border-dashed border-slate-300 pt-2 space-y-1 font-mono-num">
                <div className="flex justify-between">
                  <span>Total Amount:</span>
                  <strong>{formatCurrency(biz.currency, printJobPreview.grandTotal)}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Advance Paid:</span>
                  <span>{formatCurrency(biz.currency, printJobPreview.advancePaid)}</span>
                </div>
                <div className="flex justify-between font-bold text-slate-900">
                  <span>Balance Due:</span>
                  <span>{formatCurrency(biz.currency, Math.max(0, printJobPreview.grandTotal - printJobPreview.advancePaid))}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => setPrintJobPreview(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Job Card
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================
          MODAL: ADD / EDIT PRINTING SERVICE
         ================================================================= */}
      {serviceModalOpen && (
        <div className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={saveServiceModal}
            className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                {editingServiceId ? 'Edit Printing / Graphic Service' : 'Add Printing / Graphic Service'}
              </h3>
              <button
                type="button"
                onClick={() => setServiceModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Service Title *
                </label>
                <input
                  type="text"
                  required
                  value={serviceForm.name}
                  onChange={(e) => setServiceForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Category
                </label>
                <select
                  value={serviceForm.category}
                  onChange={(e) =>
                    setServiceForm((p) => ({ ...p, category: e.target.value as PrintingCategory }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  {PRINTING_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Pricing Basis
                </label>
                <select
                  value={serviceForm.pricingUnit}
                  onChange={(e) =>
                    setServiceForm((p) => ({ ...p, pricingUnit: e.target.value as PrintingPricingUnit }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  <option value="per_piece">Per Piece</option>
                  <option value="per_sqft">Per Sq.Ft</option>
                  <option value="per_pack">Per Pack / Set</option>
                  <option value="flat_fee">Flat Fee</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Default Size
                </label>
                <input
                  type="text"
                  value={serviceForm.defaultSize}
                  onChange={(e) => setServiceForm((p) => ({ ...p, defaultSize: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Default Paper / Media
                </label>
                <input
                  type="text"
                  value={serviceForm.defaultPaper}
                  onChange={(e) => setServiceForm((p) => ({ ...p, defaultPaper: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Sale Rate ({biz.currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={serviceForm.unitPrice}
                  onChange={(e) => setServiceForm((p) => ({ ...p, unitPrice: Number(e.target.value) || 0 }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Cost Price ({biz.currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={serviceForm.costPrice}
                  onChange={(e) => setServiceForm((p) => ({ ...p, costPrice: Number(e.target.value) || 0 }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Default Design Fee
                </label>
                <input
                  type="number"
                  min={0}
                  value={serviceForm.defaultDesignFee}
                  onChange={(e) =>
                    setServiceForm((p) => ({ ...p, defaultDesignFee: Number(e.target.value) || 0 }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Est. Turnaround (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  value={serviceForm.estDays}
                  onChange={(e) => setServiceForm((p) => ({ ...p, estDays: Number(e.target.value) || 1 }))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono-num"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setServiceModalOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Save Service
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
