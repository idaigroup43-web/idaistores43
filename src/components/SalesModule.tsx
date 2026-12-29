import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  ArrowUpDown,
  CheckCircle2,
  Columns3,
  Copy,
  DollarSign,
  Edit3,
  Eye,
  FileText,
  Link2,
  Lock,
  MessageCircle,
  MoreVertical,
  Plane,
  Plus,
  Printer,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  BusinessUnitTag,
  ExpenseRecord,
  InvoiceLine,
  InvoiceRecord,
  ItemRecord,
  SalesDocKind,
  SalesDocumentRecord,
} from '../types';
import {
  formatCurrency,
  getBizFirms,
  getNextFormattedInvoiceNo,
  matchesFirmFilter,
  nowTimeStr,
  todayStr,
  uid,
} from '../data/store';
import { SalesDocumentEditor } from './SalesDocumentEditor';
import {
  getInvoicePaymentLock,
  isEditDeletePasscodeEnabled,
} from '../utils/transactionLocks';
import { computeDocumentPaymentStatus } from '../utils/documentLinking';
import {
  applyCancelInvoiceOrDocToBiz,
  applyDeleteInvoiceOrDocToBiz,
  applySaveExpenseToBiz,
  applySaveInvoiceToBiz,
  applySaveSalesDocToBiz,
  isInvoiceCodDelivered,
} from '../utils/txAccounting';
import { PasscodePromptModal } from './PasscodePromptModal';
import {
  BUSINESS_MODULE_SOURCES,
  BusinessModuleSource,
  getInvoiceBusinessSource,
  getSalesDocBusinessSource,
} from './reports/reportUtils';

interface SalesModuleProps {
  biz: BusinessProfile;
  docKind: SalesDocKind;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onSaveInvoice: (inv: InvoiceRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onSaveExpense?: (exp: ExpenseRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onPrintInvoice: (
    inv: InvoiceRecord,
    docTitle?: string,
    autoPrint?: boolean,
    autoWhatsApp?: boolean
  ) => void;
  onOpenSettings?: () => void;
  onOpenSoftwareSettings?: () => void;
  allowedBusinessUnits?: BusinessUnitTag[] | null;
  onNewProductUploaded?: (item: ItemRecord, notifyFollowers: boolean) => void;
}

interface UnifiedSalesRow {
  id: string;
  source: 'invoice' | 'salesDoc';
  raw: InvoiceRecord | SalesDocumentRecord;
  docNo: string;
  manualInvNo?: string;
  businessUnit: BusinessModuleSource;
  firmName: string;
  partyId: string;
  partyName: string;
  phone: string;
  date: string;
  time: string;
  payMode: 'cash' | 'credit';
  lines: InvoiceLine[];
  subtotal: number;
  discount: number;
  tax: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  status: 'Paid' | 'Partial' | 'Unpaid' | 'Open' | 'Converted' | 'Cancelled';
  notes?: string;
}

const DOC_META: Record<
  SalesDocKind,
  { title: string; listTitle: string; prefix: string; convertible: boolean }
> = {
  sale_invoice: {
    title: 'Types Sale Invoice',
    listTitle: 'Types Sale Invoice List',
    prefix: 'INV-',
    convertible: false,
  },
  sale_quotation: {
    title: 'Sale Quotation',
    listTitle: 'Sale Quotation List',
    prefix: 'QTN-',
    convertible: true,
  },
  proforma_invoice: {
    title: 'Proforma Invoice',
    listTitle: 'Proforma Invoice List',
    prefix: 'PRF-',
    convertible: true,
  },
  sale_order: {
    title: 'Sale Order',
    listTitle: 'Sale Order List',
    prefix: 'ORD-',
    convertible: true,
  },
  delivery_challan: {
    title: 'Delivery Challan',
    listTitle: 'Delivery Challan List',
    prefix: 'DC-',
    convertible: true,
  },
  sale_return: {
    title: 'Sale Return / Cr. Note',
    listTitle: 'Sale Return / Cr. Note List',
    prefix: 'SRN-',
    convertible: false,
  },
  job_work_out: {
    title: 'Job Work Out',
    listTitle: 'Job Work Out List',
    prefix: 'JWO-',
    convertible: true,
  },
  purchase_bill: {
    title: 'Types Purchase Invoice',
    listTitle: 'Types Purchase Invoice List',
    prefix: 'PUR-',
    convertible: false,
  },
  purchase_order: {
    title: 'Purchase Order',
    listTitle: 'Purchase Order List',
    prefix: 'PO-',
    convertible: true,
  },
  purchase_return: {
    title: 'Purchase Return / Dr. Note',
    listTitle: 'Purchase Return / Dr. Note List',
    prefix: 'PRN-',
    convertible: false,
  },
  expense: {
    title: 'Expense',
    listTitle: 'Expense List',
    prefix: 'EXP-',
    convertible: false,
  },
};

function isPurchaseKind(kind: SalesDocKind): boolean {
  return (
    kind === 'purchase_bill' ||
    kind === 'purchase_order' ||
    kind === 'purchase_return'
  );
}

function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '—';
  const d = new Date(isoDate + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export const SalesModule: React.FC<SalesModuleProps> = ({
  biz,
  docKind,
  onUpdateBiz,
  onSaveInvoice,
  onSaveExpense,
  onPrintInvoice,
  onOpenSettings,
  onOpenSoftwareSettings,
  allowedBusinessUnits = null,
  onNewProductUploaded,
}) => {
  const meta = DOC_META[docKind];
  const firms = useMemo(() => getBizFirms(biz), [biz]);
  const permittedBusinessUnits = useMemo(
    () =>
      allowedBusinessUnits && allowedBusinessUnits.length > 0
        ? BUSINESS_MODULE_SOURCES.filter((s) =>
            allowedBusinessUnits.includes(s as BusinessUnitTag)
          )
        : BUSINESS_MODULE_SOURCES,
    [allowedBusinessUnits]
  );
  const [firmFilter, setFirmFilter] = useState<string>('all');
  const [businessFilter, setBusinessFilter] = useState<'all' | BusinessModuleSource>(() =>
    permittedBusinessUnits.length === 1 ? permittedBusinessUnits[0] : 'all'
  );
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'cash' | 'credit' | 'due'>('all');
  const [sortAsc, setSortAsc] = useState(false);
  const [selectedId, setSelectedId] = useState<string>('');
  const [openMenuId, setOpenMenuId] = useState<string>('');
  const [openMenuPos, setOpenMenuPos] = useState<{
    top: number;
    bottom: number;
    right: number;
    openUpward: boolean;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string>('');
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    manualBillNo: true,
    business: true,
    firm: true,
    time: true,
    transaction: true,
    balanceDue: true,
    status: true,
  });

  const [lockAlertRow, setLockAlertRow] = useState<{
    docNo: string;
    receiptNos: string[];
  } | null>(null);
  const [passcodeChallenge, setPasscodeChallenge] = useState<{
    title: string;
    description: string;
    actionLabel: string;
    run: () => void;
  } | null>(null);

  // Full multi-tab editor state (supports editing, duplicating, or creating Sale Return / Challan)
  const [editorState, setEditorState] = useState<{
    open: boolean;
    targetDocKind: SalesDocKind;
    convertingSourceDocId?: string;
    existing: {
      source: 'invoice' | 'salesDoc';
      raw: InvoiceRecord | SalesDocumentRecord;
      asNewClone?: boolean;
    } | null;
  }>({ open: false, targetDocKind: docKind, existing: null });

  useEffect(() => {
    setSelectedId('');
    setSearch('');
    setFilterTab('all');
    setOpenMenuId('');
    setConfirmDeleteId('');
    setEditorState({ open: false, targetDocKind: docKind, existing: null });
  }, [docKind]);

  useEffect(() => {
    if (!openMenuId && !colPickerOpen) return;
    const closeAll = () => {
      setOpenMenuId('');
      setOpenMenuPos(null);
      setConfirmDeleteId('');
      setColPickerOpen(false);
    };
    window.addEventListener('click', closeAll);
    window.addEventListener('resize', closeAll);
    return () => {
      window.removeEventListener('click', closeAll);
      window.removeEventListener('resize', closeAll);
    };
  }, [openMenuId, colPickerOpen]);

  const isPurchase = isPurchaseKind(docKind);

  const allRows: UnifiedSalesRow[] = useMemo(() => {
    if (docKind === 'sale_invoice' || docKind === 'purchase_bill') {
      const targetInvType = docKind === 'purchase_bill' ? 'purchase' : 'sale';
      return biz.invoices
        .filter((inv) => inv.type === targetInvType)
        .map((inv) => {
          const isCancelled = inv.status === 'Cancelled';
          const codDelivered = isInvoiceCodDelivered(inv);
          const paid = isCancelled
            ? 0
            : codDelivered
              ? inv.grandTotal
              : typeof inv.paidAmount === 'number'
                ? inv.paidAmount
                : inv.payMode === 'cash'
                  ? inv.grandTotal
                  : 0;
          const balanceDue = isCancelled ? 0 : Math.max(0, inv.grandTotal - paid);
          const status: UnifiedSalesRow['status'] = isCancelled
            ? 'Cancelled'
            : codDelivered
              ? 'Paid'
              : computeDocumentPaymentStatus(inv.grandTotal, paid, inv.status, false);
          const party = biz.parties.find((p) => p.id === inv.partyId);
          const resolvedFirmName =
            inv.firmName || firms.find((f) => f.id === inv.firmId)?.name || firms[0]?.name || biz.name;
          return {
            id: inv.id,
            source: 'invoice',
            raw: inv,
            docNo: inv.invNo,
            manualInvNo: inv.manualInvNo,
            businessUnit: getInvoiceBusinessSource(inv, biz),
            firmName: resolvedFirmName,
            partyId: inv.partyId,
            partyName: inv.partyName,
            phone: inv.phone || party?.phone || '',
            date: inv.date,
            time: inv.time || '—',
            payMode: inv.payMode,
            lines: inv.lines,
            subtotal: inv.subtotal,
            discount: inv.discount,
            tax: inv.tax,
            grandTotal: inv.grandTotal,
            paidAmount: paid,
            balanceDue,
            status,
            notes: inv.notes,
          };
        });
    }

    return (biz.salesDocs || [])
      .filter((d) => d.docType === docKind)
      .map((d) => {
        const isCancelled = d.status === 'Cancelled';
        const paid = isCancelled ? 0 : d.paidAmount;
        const balanceDue = isCancelled ? 0 : Math.max(0, d.grandTotal - paid);
        const convertible = d.docType !== 'sale_return' && d.docType !== 'purchase_return';
        const status: UnifiedSalesRow['status'] =
          d.status === 'Cancelled' || d.status === 'Converted'
            ? d.status
            : computeDocumentPaymentStatus(d.grandTotal, paid, d.status, convertible);
        const party = biz.parties.find((p) => p.id === d.partyId);
        const resolvedFirmName =
          d.firmName || firms.find((f) => f.id === d.firmId)?.name || firms[0]?.name || biz.name;
        return {
          id: d.id,
          source: 'salesDoc',
          raw: d,
          docNo: d.docNo,
          manualInvNo: d.manualInvNo,
          businessUnit: getSalesDocBusinessSource(d, biz),
          firmName: resolvedFirmName,
          partyId: d.partyId,
          partyName: d.partyName,
          phone: d.phone || party?.phone || '',
          date: d.date,
          time: d.time || '—',
          payMode: d.payMode,
          lines: d.lines,
          subtotal: d.subtotal,
          discount: d.discount,
          tax: d.tax,
          grandTotal: d.grandTotal,
          paidAmount: paid,
          balanceDue,
          status,
          notes: d.notes,
        };
      });
  }, [biz, firms, docKind]);

  const firmScopedRows = useMemo(
    () =>
      allRows.filter(
        (r) =>
          matchesFirmFilter(r.raw, firmFilter, firms) &&
          (!allowedBusinessUnits ||
            allowedBusinessUnits.length === 0 ||
            allowedBusinessUnits.includes(r.businessUnit as BusinessUnitTag)) &&
          (businessFilter === 'all' || r.businessUnit === businessFilter)
      ),
    [allRows, firmFilter, firms, allowedBusinessUnits, businessFilter]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = firmScopedRows.filter((r) => {
      if (fromDate && r.date < fromDate) return false;
      if (toDate && r.date > toDate) return false;
      if (filterTab === 'cash' && r.payMode !== 'cash') return false;
      if (filterTab === 'credit' && r.payMode !== 'credit') return false;
      if (filterTab === 'due' && r.balanceDue <= 0.01) return false;
      if (!q) return true;
      return (
        r.partyName.toLowerCase().includes(q) ||
        r.docNo.toLowerCase().includes(q) ||
        (r.manualInvNo || '').toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const cmp = a.date.localeCompare(b.date) || a.docNo.localeCompare(b.docNo);
      return sortAsc ? cmp : -cmp;
    });
  }, [firmScopedRows, fromDate, toDate, filterTab, search, sortAsc]);

  const activeRows = firmScopedRows.filter((r) => r.status !== 'Cancelled');
  const paidTotal = activeRows.reduce((s, r) => s + r.paidAmount, 0);
  const unpaidTotal = activeRows.reduce((s, r) => s + r.balanceDue, 0);
  const grandAllTotal = paidTotal + unpaidTotal;

  const selectedRow = firmScopedRows.find((r) => r.id === selectedId) || null;

  const handleSaveFromEditorInvoice = (
    inv: InvoiceRecord,
    printAfter: boolean,
    keepOpen = false
  ) => {
    const existing = biz.invoices.find((i) => i.id === inv.id);
    if (existing) {
      onUpdateBiz((b) => applySaveInvoiceToBiz(b, inv, uid));
      if (!keepOpen || printAfter) {
        onPrintInvoice(
          inv,
          inv.type === 'purchase' ? 'Purchase Bill' : 'Tax Invoice',
          printAfter
        );
      }
    } else {
      onSaveInvoice(inv, printAfter, keepOpen);
    }
    if (editorState.convertingSourceDocId) {
      const convertedSourceId = editorState.convertingSourceDocId;
      onUpdateBiz((b) => ({
        ...b,
        salesDocs: (b.salesDocs || []).map((d) =>
          d.id === convertedSourceId ? { ...d, status: 'Converted' } : d
        ),
      }));
    }
    setSelectedId(inv.id);
    if (!keepOpen) {
      setEditorState({ open: false, targetDocKind: docKind, existing: null });
    }
  };

  const handleSaveFromEditorSalesDoc = (
    docRec: SalesDocumentRecord,
    printAfter: boolean,
    keepOpen = false
  ) => {
    const savedDocTitle = DOC_META[docRec.docType]?.title || meta.title;
    onUpdateBiz((b) => applySaveSalesDocToBiz(b, docRec));

    if (!keepOpen || printAfter) {
      onPrintInvoice(
        {
          ...docRec,
          invNo: docRec.docNo,
          type: isPurchaseKind(docRec.docType) ? 'purchase' : 'sale',
          status:
            docRec.status === 'Cancelled'
              ? 'Cancelled'
              : (computeDocumentPaymentStatus(
                  docRec.grandTotal,
                  docRec.paidAmount || 0,
                  docRec.status,
                  false
                ) as InvoiceRecord['status']),
        },
        savedDocTitle,
        printAfter
      );
    }
    setSelectedId(docRec.id);
    if (!keepOpen) {
      setEditorState({ open: false, targetDocKind: docKind, existing: null });
    }
  };

  const handleSaveFromEditorExpense = (
    exp: ExpenseRecord,
    printAfter: boolean,
    keepOpen = false
  ) => {
    if (onSaveExpense) {
      onSaveExpense(exp, printAfter, keepOpen);
    } else {
      onUpdateBiz((b) => applySaveExpenseToBiz(b, exp, uid));
    }
    if (!keepOpen) {
      setEditorState({ open: false, targetDocKind: docKind, existing: null });
    }
  };

  const handleMarkPaid = (row: UnifiedSalesRow) => {
    onUpdateBiz((b) => {
      if (row.source === 'invoice') {
        const inv = b.invoices.find((i) => i.id === row.id);
        if (!inv) return b;
        return applySaveInvoiceToBiz(
          b,
          { ...inv, paidAmount: inv.grandTotal, status: 'Paid' },
          uid
        );
      }
      return {
        ...b,
        salesDocs: (b.salesDocs || []).map((d) =>
          d.id === row.id ? { ...d, paidAmount: d.grandTotal, status: 'Paid' } : d
        ),
      };
    });
  };

  const handleCancelRow = (row: UnifiedSalesRow) => {
    if (row.status === 'Cancelled') return;
    onUpdateBiz((b) => applyCancelInvoiceOrDocToBiz(b, row.source, row.id));
    setOpenMenuId('');
  };

  const handleConvertToInvoice = (row: UnifiedSalesRow) => {
    if (row.source !== 'salesDoc' || row.status === 'Converted') return;
    const targetIsPurchase = isPurchaseKind(docKind);
    const targetDocKind: SalesDocKind = targetIsPurchase ? 'purchase_bill' : 'sale_invoice';
    const rawDoc = row.raw as SalesDocumentRecord;
    const preparedRaw: SalesDocumentRecord = {
      ...rawDoc,
      notes: `Converted from ${row.docNo}${row.notes ? ` · ${row.notes}` : ''}`,
    };
    setOpenMenuId('');
    setEditorState({
      open: true,
      targetDocKind,
      convertingSourceDocId: row.id,
      existing: {
        source: 'salesDoc',
        raw: preparedRaw,
        asNewClone: true,
      },
    });
  };

  const runWithPasscodeCheck = (
    title: string,
    description: string,
    actionLabel: string,
    fn: () => void
  ) => {
    if (isEditDeletePasscodeEnabled(biz)) {
      setPasscodeChallenge({ title, description, actionLabel, run: fn });
      return;
    }
    fn();
  };

  const attemptEditRow = (row: UnifiedSalesRow) => {
    setOpenMenuId('');
    runWithPasscodeCheck(
      'Passcode Required to Edit',
      `Enter your Edit / Delete passcode to edit ${row.docNo}.`,
      'Unlock & Edit',
      () =>
        setEditorState({
          open: true,
          targetDocKind: docKind,
          existing: { source: row.source, raw: row.raw },
        })
    );
  };

  const attemptCancelRow = (row: UnifiedSalesRow) => {
    if (row.status === 'Cancelled') return;
    const pLock = getInvoicePaymentLock(biz, row.id, row.docNo);
    if (pLock.locked) {
      setOpenMenuId('');
      setLockAlertRow({ docNo: row.docNo, receiptNos: pLock.receiptNos });
      return;
    }
    runWithPasscodeCheck(
      'Passcode Required to Cancel',
      `Enter your Edit / Delete passcode to cancel ${row.docNo}.`,
      'Unlock & Cancel',
      () => handleCancelRow(row)
    );
  };

  const handleDeleteRow = (row: UnifiedSalesRow) => {
    const pLock = getInvoicePaymentLock(biz, row.id, row.docNo);
    if (pLock.locked) {
      setConfirmDeleteId('');
      setOpenMenuId('');
      setLockAlertRow({ docNo: row.docNo, receiptNos: pLock.receiptNos });
      return;
    }
    const label =
      row.source === 'invoice'
        ? (row.raw as InvoiceRecord).invNo?.startsWith('POS')
          ? 'POS'
          : (row.raw as InvoiceRecord).type === 'purchase'
            ? 'Purchase Bill'
            : 'Sale Invoice'
        : meta.title;
    onUpdateBiz((b) => applyDeleteInvoiceOrDocToBiz(b, row.source, row.id, label, uid));
    if (selectedId === row.id) setSelectedId('');
    setConfirmDeleteId('');
    setOpenMenuId('');
  };

  const attemptDeleteRow = (row: UnifiedSalesRow) => {
    const pLock = getInvoicePaymentLock(biz, row.id, row.docNo);
    if (pLock.locked) {
      setConfirmDeleteId('');
      setOpenMenuId('');
      setLockAlertRow({ docNo: row.docNo, receiptNos: pLock.receiptNos });
      return;
    }
    runWithPasscodeCheck(
      'Passcode Required to Delete',
      `Enter your Edit / Delete passcode to delete ${row.docNo}.`,
      'Unlock & Delete',
      () => handleDeleteRow(row)
    );
  };

  const openRowPreview = (
    row: UnifiedSalesRow,
    customTitle?: string,
    autoPrint = false,
    autoWhatsApp = false
  ) => {
    const title =
      customTitle ||
      (docKind === 'sale_invoice'
        ? 'Tax Invoice'
        : docKind === 'purchase_bill'
          ? 'Purchase Bill'
          : meta.title);
    onPrintInvoice(
      {
        ...(row.raw as InvoiceRecord),
        id: row.id,
        invNo: row.docNo,
        type: isPurchase ? 'purchase' : 'sale',
        date: row.date,
        time: row.time,
        partyId: row.partyId,
        partyName: row.partyName,
        phone: row.phone,
        payMode: row.payMode,
        lines: row.lines,
        subtotal: row.subtotal,
        discount: row.discount,
        tax: row.tax,
        grandTotal: row.grandTotal,
        paidAmount: row.paidAmount,
      },
      title,
      autoPrint,
      autoWhatsApp
    );
    setOpenMenuId('');
  };

  return (
    <div className="space-y-4">
      {/* Top Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3 shadow-2xs">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <span className="w-6 h-6 rounded-md bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <DollarSign className="w-3.5 h-3.5" />
          </span>
          <span>{meta.title}</span>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center gap-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 xl:flex xl:flex-1 items-center gap-2 min-w-0">
            <div className="flex-1 min-w-0 bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                PAID
              </div>
              <div className="text-sm font-bold text-emerald-800 font-mono-num mt-0.5 truncate">
                {formatCurrency(biz.currency, paidTotal)}
              </div>
            </div>

            <div className="flex-1 min-w-0 bg-sky-50/80 border border-sky-200 rounded-xl px-3 py-2 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                UNPAID
              </div>
              <div className="text-sm font-bold text-blue-800 font-mono-num mt-0.5 truncate">
                {formatCurrency(biz.currency, unpaidTotal)}
              </div>
            </div>

            <div className="flex-1 min-w-0 bg-amber-50/80 border border-amber-200 rounded-xl px-3 py-2 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                TOTAL
              </div>
              <div className="text-sm font-bold text-amber-900 font-mono-num mt-0.5 truncate">
                {formatCurrency(biz.currency, grandAllTotal)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto min-w-0">
            <select
              value={firmFilter}
              onChange={(e) => setFirmFilter(e.target.value)}
              className="px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-700 cursor-pointer focus:outline-none focus:border-indigo-500 min-w-0 flex-1 sm:flex-initial max-w-full sm:max-w-[165px]"
              title="Filter by Firm"
            >
              {firms.length !== 1 && <option value="all">All Firms</option>}
              {firms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>

            <select
              value={businessFilter}
              onChange={(e) =>
                setBusinessFilter(e.target.value as 'all' | BusinessModuleSource)
              }
              className="px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-700 cursor-pointer focus:outline-none focus:border-indigo-500 min-w-0 flex-1 sm:flex-initial max-w-full sm:max-w-[165px]"
              title="Filter by Business Unit"
            >
              {permittedBusinessUnits.length > 1 && (
                <option value="all">All Business</option>
              )}
              {permittedBusinessUnits.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() =>
                setEditorState({ open: true, targetDocKind: docKind, existing: null })
              }
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Add New
            </button>
          </div>
        </div>
      </div>

      {/* Main Split View: List (Left) + Document Details (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.55fr_1fr] gap-4 items-stretch min-h-[540px]">
        {/* Left Panel */}
        <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-visible shadow-2xs">
          <div className="p-3 sm:p-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">{meta.listTitle}</h3>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-num"
                />
                <span>to</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by party, doc no, MBN or phone..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-4 bg-slate-100/80 p-1 rounded-lg gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'cash', label: 'Cash' },
                  { id: 'credit', label: 'Credit' },
                  { id: 'due', label: 'Due' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    filterTab === tab.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-x-auto overflow-y-visible">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px]">
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">DOC NO.</th>
                  {visibleCols.manualBillNo && (
                    <th
                      className="py-2.5 px-3 text-left font-semibold whitespace-nowrap"
                      title="Manual Bill Number"
                    >
                      MBN
                    </th>
                  )}
                  <th className="py-2.5 px-3 text-left font-semibold">PARTY</th>
                  {visibleCols.business && (
                    <th className="py-2.5 px-3 text-left font-semibold">BUSINESS</th>
                  )}
                  {visibleCols.firm && <th className="py-2.5 px-3 text-left font-semibold">FIRM</th>}
                  <th className="py-2.5 px-3 text-left font-semibold">
                    <button
                      type="button"
                      onClick={() => setSortAsc((v) => !v)}
                      className="inline-flex items-center gap-1 hover:text-slate-800 cursor-pointer"
                    >
                      DATE <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  {visibleCols.time && <th className="py-2.5 px-3 text-left font-semibold">TIME</th>}
                  {visibleCols.transaction && (
                    <th className="py-2.5 px-3 text-center font-semibold">TRANSACTION</th>
                  )}
                  {visibleCols.balanceDue && (
                    <th className="py-2.5 px-3 text-right font-semibold">BALANCE DUE</th>
                  )}
                  <th className="py-2.5 px-3 text-right font-semibold">AMOUNT</th>
                  {visibleCols.status && (
                    <th className="py-2.5 px-3 text-center font-semibold">STATUS</th>
                  )}
                  <th
                    className="py-2.5 px-2.5 text-right font-semibold relative"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setColPickerOpen((v) => !v)}
                      title="Toggle Columns"
                      className="p-1 text-slate-500 hover:text-slate-800 rounded cursor-pointer"
                    >
                      <Columns3 className="w-3.5 h-3.5" />
                    </button>

                    {colPickerOpen && (
                      <div className="absolute right-2 top-full mt-1 w-48 bg-white border border-slate-200 rounded-xl shadow-lg z-30 p-2.5 text-left space-y-1.5 font-normal">
                        {(
                          [
                            { key: 'manualBillNo', label: 'MBN (Manual Bill No.)' },
                            { key: 'business', label: 'Business Unit' },
                            { key: 'firm', label: 'Firm' },
                            { key: 'time', label: 'Time' },
                            { key: 'transaction', label: 'Transaction' },
                            { key: 'balanceDue', label: 'Balance Due' },
                            { key: 'status', label: 'Status' },
                          ] as const
                        ).map((c) => (
                          <label
                            key={c.key}
                            className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={visibleCols[c.key]}
                              onChange={(e) =>
                                setVisibleCols((prev) => ({
                                  ...prev,
                                  [c.key]: e.target.checked,
                                }))
                              }
                              className="accent-indigo-600"
                            />
                            <span>{c.label}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-14 text-center text-slate-400">
                      No documents found. Click &quot;+ Add New&quot; to create one.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, idx) => {
                    const isSelected = selectedId === row.id;
                    const isMenuOpen = openMenuId === row.id;
                    const openUpward =
                      filteredRows.length >= 4 && idx >= filteredRows.length - 3;
                    const paymentLock = getInvoicePaymentLock(biz, row.id, row.docNo);

                    return (
                      <tr
                        key={row.id}
                        onClick={() => setSelectedId(row.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 whitespace-nowrap">
                            <span>{row.docNo}</span>
                            {paymentLock.locked && (
                              <span
                                title={`Locked: Linked to Payment (${paymentLock.receiptNos.join(', ')})`}
                                className="inline-flex items-center text-amber-600"
                              >
                                <Lock className="w-3 h-3" />
                              </span>
                            )}
                            {(row.raw.linkedAdjustments?.length || 0) > 0 && !paymentLock.locked && (
                              <span
                                title={`Linked to ${row.raw.linkedAdjustments!.length} doc(s)`}
                                className="inline-flex items-center text-emerald-600"
                              >
                                <Link2 className="w-3 h-3" />
                              </span>
                            )}
                          </span>
                        </td>
                        {visibleCols.manualBillNo && (
                          <td className="py-2.5 px-3 font-mono-num text-slate-700 whitespace-nowrap">
                            {row.manualInvNo ? (
                              <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-semibold text-[11px]">
                                {row.manualInvNo}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        )}
                        <td className="py-2.5 px-3 text-slate-800 font-medium max-w-[160px] truncate">
                          {row.partyName}
                        </td>
                        {visibleCols.business && (
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                                row.businessUnit === 'Restaurant'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : row.businessUnit === 'Travel Agency'
                                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                                    : row.businessUnit === 'Printing Press'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : row.businessUnit === 'Pizza Shop'
                                        ? 'bg-orange-50 text-orange-700 border-orange-200'
                                        : row.businessUnit === 'Pharmacy'
                                          ? 'bg-teal-50 text-teal-700 border-teal-200'
                                          : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {row.businessUnit}
                            </span>
                          </td>
                        )}
                        {visibleCols.firm && (
                          <td className="py-2.5 px-3 max-w-[140px] truncate">
                            <span className="inline-block px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold truncate max-w-[130px]">
                              {row.firmName}
                            </span>
                          </td>
                        )}
                        <td className="py-2.5 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                          {formatDisplayDate(row.date)}
                        </td>
                        {visibleCols.time && (
                          <td className="py-2.5 px-3 font-mono-num text-slate-500">
                            {row.time}
                          </td>
                        )}
                        {visibleCols.transaction && (
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                                row.payMode === 'cash'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {row.payMode}
                            </span>
                          </td>
                        )}
                        {visibleCols.balanceDue && (
                          <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                            {formatCurrency(biz.currency, row.balanceDue)}
                          </td>
                        )}
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold text-slate-900">
                          {formatCurrency(biz.currency, row.grandTotal)}
                        </td>
                        {visibleCols.status && (
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                                row.status === 'Paid'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : row.status === 'Partial'
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : row.status === 'Unpaid'
                                      ? 'bg-rose-50 text-rose-600 border border-rose-200'
                                      : row.status === 'Cancelled'
                                        ? 'bg-slate-100 text-slate-600 border border-slate-200'
                                        : row.status === 'Converted'
                                          ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                          : 'bg-sky-50 text-sky-700 border border-sky-200'
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                        )}

                        {/* 3-DOT ACTION MENU COLUMN */}
                        <td
                          className="py-2.5 px-2.5 text-right relative"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              const spaceBelow = window.innerHeight - rect.bottom;
                              const shouldOpenUp = spaceBelow < 320 && rect.top > spaceBelow;
                              setConfirmDeleteId('');
                              if (isMenuOpen) {
                                setOpenMenuId('');
                                setOpenMenuPos(null);
                              } else {
                                setOpenMenuPos({
                                  top: rect.bottom + 4,
                                  bottom: window.innerHeight - rect.top + 4,
                                  right: Math.max(8, window.innerWidth - rect.right),
                                  openUpward: shouldOpenUp,
                                });
                                setOpenMenuId(row.id);
                              }
                            }}
                            className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                              isMenuOpen
                                ? 'bg-indigo-100 text-indigo-700'
                                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                            }`}
                            title="Actions"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* FIXED FLOATING 3-DOT MENU OUTSIDE OVERFLOW TABLE */}
          {openMenuId &&
            openMenuPos &&
            (() => {
              const menuRow = filteredRows.find((r) => r.id === openMenuId);
              if (!menuRow) return null;
              const menuPaymentLock = getInvoicePaymentLock(biz, menuRow.id, menuRow.docNo);
              return (
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    right: openMenuPos.right,
                    ...(openMenuPos.openUpward
                      ? { bottom: openMenuPos.bottom }
                      : { top: openMenuPos.top }),
                  }}
                  className="fixed z-[70] w-56 max-h-[75vh] overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-2xl py-1 text-left text-xs"
                >
                  <button
                    type="button"
                    onClick={() => attemptEditRow(menuRow)}
                    className="w-full px-3.5 py-1.5 hover:bg-slate-50 text-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId('');
                      setOpenMenuPos(null);
                      setEditorState({
                        open: true,
                        targetDocKind: docKind,
                        existing: {
                          source: menuRow.source,
                          raw: menuRow.raw,
                          asNewClone: true,
                        },
                      });
                    }}
                    className="w-full px-3.5 py-1.5 hover:bg-slate-50 text-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                    <span>Duplicate</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openRowPreview(menuRow)}
                    className="w-full px-3.5 py-1.5 hover:bg-slate-50 text-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-slate-500" />
                    <span>Preview</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openRowPreview(menuRow, undefined, true)}
                    className="w-full px-3.5 py-1.5 hover:bg-slate-50 text-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-500" />
                    <span>Print</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openRowPreview(menuRow, undefined, false, true)}
                    className="w-full px-3.5 py-1.5 hover:bg-emerald-50 text-emerald-700 font-semibold flex items-center gap-2.5 cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Send PDF on WhatsApp</span>
                  </button>

                  {!isPurchase && (
                    <>
                      <button
                        type="button"
                        onClick={() => openRowPreview(menuRow, 'Delivery Challan')}
                        className="w-full px-3.5 py-1.5 hover:bg-slate-50 text-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-slate-500" />
                        <span>Preview Delivery Challan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId('');
                          setOpenMenuPos(null);
                          setEditorState({
                            open: true,
                            targetDocKind: 'sale_return',
                            existing: {
                              source: menuRow.source,
                              raw: menuRow.raw,
                              asNewClone: true,
                            },
                          });
                        }}
                        className="w-full px-3.5 py-1.5 hover:bg-slate-50 text-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Undo2 className="w-3.5 h-3.5 text-slate-500" />
                        <span>Sale Return</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId('');
                          setOpenMenuPos(null);
                          setEditorState({
                            open: true,
                            targetDocKind: 'delivery_challan',
                            existing: {
                              source: menuRow.source,
                              raw: menuRow.raw,
                              asNewClone: true,
                            },
                          });
                        }}
                        className="w-full px-3.5 py-1.5 hover:bg-slate-50 text-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Undo2 className="w-3.5 h-3.5 text-slate-500" />
                        <span>Delivery Challan</span>
                      </button>
                    </>
                  )}

                  {isPurchase && docKind !== 'purchase_return' && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId('');
                        setOpenMenuPos(null);
                        setEditorState({
                          open: true,
                          targetDocKind: 'purchase_return',
                          existing: {
                            source: menuRow.source,
                            raw: menuRow.raw,
                            asNewClone: true,
                          },
                        });
                      }}
                      className="w-full px-3.5 py-1.5 hover:bg-slate-50 text-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Undo2 className="w-3.5 h-3.5 text-slate-500" />
                      <span>Purchase Return</span>
                    </button>
                  )}

                  {meta.convertible &&
                    menuRow.status !== 'Converted' &&
                    menuRow.status !== 'Cancelled' && (
                      <button
                        type="button"
                        onClick={() => {
                          handleConvertToInvoice(menuRow);
                          setOpenMenuId('');
                          setOpenMenuPos(null);
                        }}
                        className="w-full px-3.5 py-1.5 hover:bg-indigo-50 text-indigo-700 font-medium flex items-center gap-2.5 cursor-pointer"
                      >
                        <ArrowRightCircle className="w-3.5 h-3.5 text-indigo-600" />
                        <span>
                          {isPurchase ? 'Convert to Purchase Bill' : 'Convert to Sale Invoice'}
                        </span>
                      </button>
                    )}

                  <div className="my-1 border-t border-slate-100" />

                  <button
                    type="button"
                    onClick={() => attemptCancelRow(menuRow)}
                    disabled={menuRow.status === 'Cancelled'}
                    className="w-full px-3.5 py-1.5 hover:bg-amber-50 text-amber-600 disabled:opacity-40 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {menuRow.status === 'Cancelled'
                        ? 'Cancelled'
                        : docKind === 'sale_invoice'
                          ? 'Cancel Invoice'
                          : docKind === 'purchase_bill'
                            ? 'Cancel Bill'
                            : `Cancel ${meta.title}`}
                    </span>
                  </button>

                  {menuPaymentLock.locked ? (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId('');
                        setOpenMenuPos(null);
                        setLockAlertRow({
                          docNo: menuRow.docNo,
                          receiptNos: menuPaymentLock.receiptNos,
                        });
                      }}
                      className="w-full px-3.5 py-1.5 bg-amber-50/70 hover:bg-amber-50 text-amber-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5 text-amber-600" />
                      <span>Locked (Payment Linked)</span>
                    </button>
                  ) : confirmDeleteId === menuRow.id ? (
                    <div className="px-3.5 py-1.5 flex items-center justify-between gap-2 bg-rose-50">
                      <span className="text-[11px] font-semibold text-rose-700">Confirm?</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => attemptDeleteRow(menuRow)}
                          className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px] font-semibold cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId('')}
                          className="px-2 py-0.5 bg-white border border-slate-200 text-slate-700 rounded text-[11px] font-semibold cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(menuRow.id)}
                      className="w-full px-3.5 py-1.5 hover:bg-rose-50 text-rose-600 flex items-center gap-2.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              );
            })()}
        </div>

        {/* Right Panel: Document Details */}
        <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-2xs">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Document Details</h3>
            {selectedRow && (
              <div className="text-right font-mono-num">
                <div className="text-xs font-bold text-indigo-700">{selectedRow.docNo}</div>
                {selectedRow.manualInvNo && (
                  <div className="text-[11px] font-semibold text-slate-600">
                    MBN: {selectedRow.manualInvNo}
                  </div>
                )}
              </div>
            )}
          </div>

          {!selectedRow ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-400">
              <FileText className="w-10 h-10 mb-3 text-slate-300" />
              <div className="text-sm font-bold text-slate-600">
                Select a document to view details
              </div>
              <p className="text-xs text-slate-400 mt-1 max-w-xs">
                Click on any document from the list to view its detailed information and items
              </p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between p-4 space-y-4 overflow-y-auto">
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-semibold">Party</div>
                    <div className="font-bold text-slate-900 mt-0.5">{selectedRow.partyName}</div>
                    {selectedRow.phone && (
                      <div className="text-[11px] text-slate-500 font-mono-num">
                        {selectedRow.phone}
                      </div>
                    )}
                    {selectedRow.raw.billingAddress && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {selectedRow.raw.billingAddress}
                      </div>
                    )}
                    {selectedRow.manualInvNo && (
                      <div className="text-[11px] font-semibold text-slate-700 font-mono-num mt-1">
                        MBN: {selectedRow.manualInvNo}
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-500 uppercase font-semibold">
                      Date &amp; Time
                    </div>
                    <div className="font-semibold text-slate-900 font-mono-num mt-0.5">
                      {formatDisplayDate(selectedRow.date)} · {selectedRow.time}
                    </div>
                    <div className="text-[11px] text-slate-500 uppercase">
                      {selectedRow.payMode} · {selectedRow.status}
                    </div>
                    <div className="text-[11px] font-semibold text-indigo-700 mt-0.5">
                      {selectedRow.firmName} · {selectedRow.businessUnit}
                    </div>
                    {selectedRow.raw.godown && (
                      <div className="text-[11px] text-slate-500">{selectedRow.raw.godown}</div>
                    )}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-3 text-left font-semibold">Item</th>
                        <th className="py-2 px-3 text-right font-semibold">Qty</th>
                        <th className="py-2 px-3 text-right font-semibold">Rate</th>
                        <th className="py-2 px-3 text-right font-semibold">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedRow.lines.map((l, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3 font-medium text-slate-800">{l.name}</td>
                          <td className="py-2 px-3 text-right font-mono-num text-slate-600">
                            {l.qty} {l.unit}
                          </td>
                          <td className="py-2 px-3 text-right font-mono-num text-slate-600">
                            {formatCurrency(biz.currency, l.price)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono-num font-bold text-slate-900">
                            {formatCurrency(biz.currency, l.total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {(selectedRow.raw.transportName ||
                  selectedRow.raw.vehicleNumber ||
                  selectedRow.raw.deliveryLocation) && (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
                    <div className="text-[10px] text-slate-500 uppercase font-semibold">
                      Delivery Details
                    </div>
                    {selectedRow.raw.transportName && (
                      <div className="text-slate-700">
                        Transport: <strong>{selectedRow.raw.transportName}</strong>
                      </div>
                    )}
                    {selectedRow.raw.vehicleNumber && (
                      <div className="text-slate-700">
                        Vehicle: <strong>{selectedRow.raw.vehicleNumber}</strong>
                      </div>
                    )}
                    {selectedRow.raw.deliveryLocation && (
                      <div className="text-slate-700">
                        Location: <strong>{selectedRow.raw.deliveryLocation}</strong>
                      </div>
                    )}
                  </div>
                )}

                {selectedRow.raw.travelBooking && (
                  <div className="p-3 bg-emerald-50/60 rounded-xl border border-emerald-200 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[10px] text-emerald-800 uppercase font-bold">
                        <Plane className="w-3.5 h-3.5" />
                        Travel Agency ({selectedRow.raw.travelBooking.serviceCategory})
                      </span>
                      <span className="font-mono-num text-[11px] font-semibold text-emerald-700">
                        {selectedRow.raw.travelBooking.paxList?.length || 0} PAX
                      </span>
                    </div>
                    {selectedRow.raw.travelBooking.packageName && (
                      <div className="text-slate-800">
                        Package: <strong>{selectedRow.raw.travelBooking.packageName}</strong>
                        {selectedRow.raw.travelBooking.destination
                          ? ` (${selectedRow.raw.travelBooking.destination})`
                          : ''}
                      </div>
                    )}
                    {selectedRow.raw.travelBooking.hotelName && (
                      <div className="text-slate-700">
                        Hotel: <strong>{selectedRow.raw.travelBooking.hotelName}</strong>
                        {selectedRow.raw.travelBooking.hotelCity
                          ? `, ${selectedRow.raw.travelBooking.hotelCity}`
                          : ''}
                        {selectedRow.raw.travelBooking.checkInDate
                          ? ` (${selectedRow.raw.travelBooking.checkInDate} → ${selectedRow.raw.travelBooking.checkOutDate || '-'})`
                          : ''}
                      </div>
                    )}
                    {(selectedRow.raw.travelBooking.airlineName ||
                      selectedRow.raw.travelBooking.pnrCode ||
                      selectedRow.raw.travelBooking.ticketNumber) && (
                      <div className="text-slate-700 font-mono-num">
                        Flight: <strong>{selectedRow.raw.travelBooking.airlineName || '-'}</strong>{' '}
                        {selectedRow.raw.travelBooking.flightNo || ''}{' '}
                        {selectedRow.raw.travelBooking.pnrCode
                          ? `· PNR: ${selectedRow.raw.travelBooking.pnrCode}`
                          : ''}{' '}
                        {selectedRow.raw.travelBooking.ticketNumber
                          ? `· Tkt: ${selectedRow.raw.travelBooking.ticketNumber}`
                          : ''}
                      </div>
                    )}
                    {(selectedRow.raw.travelBooking.busOperator ||
                      selectedRow.raw.travelBooking.transportType) && (
                      <div className="text-slate-700">
                        Bus / Transport:{' '}
                        <strong>
                          {selectedRow.raw.travelBooking.busOperator ||
                            selectedRow.raw.travelBooking.transportType}
                        </strong>
                        {selectedRow.raw.travelBooking.busRoute
                          ? ` (${selectedRow.raw.travelBooking.busRoute})`
                          : ''}
                      </div>
                    )}
                    {(selectedRow.raw.travelBooking.paxList || []).length > 0 && (
                      <div className="pt-1 border-t border-emerald-200/70 text-[11px] text-slate-700">
                        Passengers:{' '}
                        <strong>
                          {selectedRow.raw.travelBooking.paxList
                            .map((p) => p.fullName)
                            .filter(Boolean)
                            .join(', ')}
                        </strong>
                      </div>
                    )}
                  </div>
                )}

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono-num">
                      {formatCurrency(biz.currency, selectedRow.subtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Discount</span>
                    <span className="font-mono-num">
                      {formatCurrency(biz.currency, selectedRow.discount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Tax</span>
                    <span className="font-mono-num">
                      {formatCurrency(biz.currency, selectedRow.tax)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 pt-1.5 border-t border-slate-200 text-sm">
                    <span>Grand Total</span>
                    <span className="font-mono-num">
                      {formatCurrency(biz.currency, selectedRow.grandTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Paid</span>
                    <span className="font-mono-num">
                      {formatCurrency(biz.currency, selectedRow.paidAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-red-600 font-semibold">
                    <span>Balance Due</span>
                    <span className="font-mono-num">
                      {formatCurrency(biz.currency, selectedRow.balanceDue)}
                    </span>
                  </div>
                </div>

                {(selectedRow.raw.linkedAdjustments?.length || 0) > 0 && (
                  <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200 text-xs space-y-1.5">
                    <div className="flex items-center justify-between font-bold text-emerald-800">
                      <span className="inline-flex items-center gap-1.5">
                        <Link2 className="w-3.5 h-3.5" />
                        Linked Payments &amp; Bills ({selectedRow.raw.linkedAdjustments!.length})
                      </span>
                      <span className="font-mono-num">
                        {formatCurrency(
                          biz.currency,
                          selectedRow.raw.linkedAdjustments!.reduce(
                            (s, l) => s + (Number(l.amount) || 0),
                            0
                          )
                        )}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedRow.raw.linkedAdjustments!.map((lk) => (
                        <span
                          key={`${lk.targetSource}-${lk.targetId}`}
                          className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[11px] font-semibold text-emerald-800 font-mono-num"
                        >
                          #{lk.refNo} ({lk.targetDocType.replace(/_/g, ' ')}) ·{' '}
                          {formatCurrency(biz.currency, lk.amount)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => openRowPreview(selectedRow)}
                  className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Preview / Print
                </button>

                <button
                  type="button"
                  onClick={() => openRowPreview(selectedRow, undefined, false, true)}
                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> WhatsApp PDF
                </button>

                <button
                  type="button"
                  onClick={() => attemptEditRow(selectedRow)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit
                </button>

                {(() => {
                  const selLock = getInvoicePaymentLock(biz, selectedRow.id, selectedRow.docNo);
                  if (selLock.locked) {
                    return (
                      <button
                        type="button"
                        onClick={() =>
                          setLockAlertRow({
                            docNo: selectedRow.docNo,
                            receiptNos: selLock.receiptNos,
                          })
                        }
                        className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" /> Locked (Payment Linked)
                      </button>
                    );
                  }
                  if (confirmDeleteId === `detail-${selectedRow.id}`) {
                    return (
                      <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-rose-50 border border-rose-200 rounded-lg text-xs">
                        <span className="font-semibold text-rose-700">Delete?</span>
                        <button
                          type="button"
                          onClick={() => attemptDeleteRow(selectedRow)}
                          className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded font-semibold cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId('')}
                          className="px-2 py-0.5 bg-white border border-slate-200 text-slate-700 rounded font-semibold cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    );
                  }
                  return (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(`detail-${selectedRow.id}`)}
                      className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  );
                })()}

                {selectedRow.balanceDue > 0.01 &&
                  selectedRow.status !== 'Converted' &&
                  selectedRow.status !== 'Cancelled' && (
                    <button
                      type="button"
                      onClick={() => handleMarkPaid(selectedRow)}
                      className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Mark Paid
                    </button>
                  )}

                {meta.convertible &&
                  selectedRow.status !== 'Converted' &&
                  selectedRow.status !== 'Cancelled' && (
                    <button
                      type="button"
                      onClick={() => handleConvertToInvoice(selectedRow)}
                      className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowRightCircle className="w-3.5 h-3.5" />{' '}
                      {isPurchase ? 'Convert to Purchase Bill' : 'Convert to Sale Invoice'}
                    </button>
                  )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* FULL MULTI-TAB SALES DOCUMENT EDITOR */}
      {editorState.open && (
        <SalesDocumentEditor
          biz={biz}
          docKind={editorState.targetDocKind}
          initialExisting={editorState.existing}
          defaultFirmId={firmFilter !== 'all' ? firmFilter : undefined}
          defaultBusinessUnit={businessFilter !== 'all' ? businessFilter : undefined}
          allowedBusinessUnits={allowedBusinessUnits}
          onUpdateBiz={onUpdateBiz}
          onClose={() =>
            setEditorState({ open: false, targetDocKind: docKind, existing: null })
          }
          onOpenSettings={onOpenSoftwareSettings || onOpenSettings}
          hideSettingsButton={!onOpenSoftwareSettings && !onOpenSettings}
          onSaveInvoiceRecord={handleSaveFromEditorInvoice}
          onSaveSalesDocRecord={handleSaveFromEditorSalesDoc}
          onSaveExpenseRecord={handleSaveFromEditorExpense}
          onNewProductUploaded={onNewProductUploaded}
        />
      )}

      {/* Payment-Linked Delete Lock Modal */}
      {lockAlertRow && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-amber-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-bold text-amber-950">
                  Invoice / Bill Locked — Cannot Delete
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLockAlertRow(null)}
                className="text-amber-700 hover:text-amber-950 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700">
              <p>
                Document <strong className="font-mono-num">{lockAlertRow.docNo}</strong> is linked to
                Payment In / Payment Out and cannot be deleted.
              </p>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[11px] font-semibold text-slate-500 mb-1">
                  Linked Payment Receipt(s):
                </div>
                <div className="font-mono-num font-bold text-slate-900">
                  {lockAlertRow.receiptNos.join(', ')}
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setLockAlertRow(null)}
                className="px-4 py-1.5 text-xs font-semibold bg-[var(--app-primary)] text-white rounded-lg cursor-pointer"
              >
                Understood
              </button>
            </div>
          </div>
        </div>
      )}

      <PasscodePromptModal
        open={Boolean(passcodeChallenge)}
        title={passcodeChallenge?.title}
        description={passcodeChallenge?.description}
        actionLabel={passcodeChallenge?.actionLabel}
        biz={biz}
        onVerified={() => {
          const fn = passcodeChallenge?.run;
          setPasscodeChallenge(null);
          fn?.();
        }}
        onCancel={() => setPasscodeChallenge(null)}
      />
    </div>
  );
};
