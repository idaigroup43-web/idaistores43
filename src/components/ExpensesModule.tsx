import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  MoreVertical,
  Plus,
  Printer,
  Search,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  ExpenseRecord,
  InvoiceRecord,
  SalesDocumentRecord,
} from '../types';
import {
  formatCurrency,
  getBizFirms,
  getDefaultFirm,
  matchesFirmFilter,
  nowTimeStr,
  todayStr,
  uid,
} from '../data/store';
import { DEFAULT_EXPENSE_CATEGORIES, SalesDocumentEditor } from './SalesDocumentEditor';
import { isEditDeletePasscodeEnabled } from '../utils/transactionLocks';
import {
  computeDocumentPaymentStatus,
  getPettyCashSplitLabel,
} from '../utils/documentLinking';
import {
  applyDeleteExpenseFromBiz,
  applySaveInvoiceToBiz,
  applySaveSalesDocToBiz,
} from '../utils/txAccounting';
import { PasscodePromptModal } from './PasscodePromptModal';

interface ExpensesModuleProps {
  biz: BusinessProfile;
  openNewTrigger?: number;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onSaveExpense: (exp: ExpenseRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onSaveInvoice?: (inv: InvoiceRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onSaveSalesDoc?: (doc: SalesDocumentRecord, printAfter?: boolean, keepOpen?: boolean) => void;
  onPrintExpense: (inv: InvoiceRecord, docTitle?: string, autoPrint?: boolean) => void;
  onOpenSettings?: () => void;
}

type ExpenseViewTab = 'category' | 'items';

function formatDisplayDate(iso: string): string {
  if (!iso) return '-';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getExpenseItemSummary(exp: ExpenseRecord): { itemNames: string; totalQty: number } {
  if (exp.lines && exp.lines.length > 0) {
    const itemNames = exp.lines.map((l) => l.name).filter(Boolean).join(', ');
    const totalQty = exp.lines.reduce((s, l) => s + (Number(l.qty) || 0), 0);
    return { itemNames: itemNames || exp.note || exp.category, totalQty };
  }
  return { itemNames: exp.note || exp.category || '-', totalQty: 1 };
}

function getExpenseBalance(exp: ExpenseRecord): number {
  if (exp.status === 'Paid') return 0;
  if (exp.paidAmount !== undefined) {
    return Math.max(0, exp.amount - exp.paidAmount);
  }
  if (exp.payMode === 'credit') return exp.amount;
  return 0;
}

function toPrintableInvoice(exp: ExpenseRecord): InvoiceRecord {
  const lines =
    exp.lines && exp.lines.length > 0
      ? exp.lines
      : [
          {
            itemId: '',
            name: exp.note || exp.category,
            qty: 1,
            unit: 'PCS',
            price: exp.amount,
            total: exp.amount,
          },
        ];
  const paid =
    exp.paidAmount !== undefined
      ? exp.paidAmount
      : exp.payMode === 'credit'
        ? 0
        : exp.amount;
  const bal = getExpenseBalance(exp);
  return {
    id: exp.id,
    invNo: exp.expNo || `EXP-${exp.id.slice(-4).toUpperCase()}`,
    type: 'purchase',
    date: exp.date,
    time: exp.time || nowTimeStr(),
    dueDate: exp.dueDate,
    godown: exp.godown,
    firmId: exp.firmId,
    firmName: exp.firmName,
    partyId: exp.partyId || '',
    partyName: exp.partyName || exp.category,
    phone: exp.phone,
    billingName: exp.billingName,
    billingAddress: exp.billingAddress,
    payMode: exp.payMode || 'cash',
    lines,
    subtotal: exp.subtotal ?? exp.amount,
    discount: exp.discount ?? 0,
    additionalDiscPct: exp.additionalDiscPct,
    additionalDiscAmt: exp.additionalDiscAmt,
    tax: exp.tax ?? 0,
    invoiceTaxRate: exp.invoiceTaxRate,
    invoiceTaxAmt: exp.invoiceTaxAmt,
    serviceCharge: exp.serviceCharge,
    shipping: exp.shipping,
    packaging: exp.packaging,
    adjustment: exp.adjustment,
    extraCharges: exp.extraCharges,
    roundOffEnabled: exp.roundOffEnabled,
    roundOffAmt: exp.roundOffAmt,
    grandTotal: exp.amount,
    paidAmount: paid,
    status: computeDocumentPaymentStatus(
      exp.amount,
      paid,
      exp.status,
      false
    ) as InvoiceRecord['status'],
    paymentSplits: exp.paymentSplits,
    paymentTerms: exp.paymentTerms,
    notes: exp.note ? `${exp.category} — ${exp.note}` : exp.category,
  };
}

export const ExpensesModule: React.FC<ExpensesModuleProps> = ({
  biz,
  openNewTrigger = 0,
  onUpdateBiz,
  onSaveExpense,
  onSaveInvoice,
  onSaveSalesDoc,
  onPrintExpense,
  onOpenSettings,
}) => {
  const firms = useMemo(() => getBizFirms(biz), [biz]);
  const [firmFilter, setFirmFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<ExpenseViewTab>('category');
  const [leftSearch, setLeftSearch] = useState('');
  const [showLeftSearch, setShowLeftSearch] = useState(false);
  const [tableSearch, setTableSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedItemName, setSelectedItemName] = useState<string>('');

  // Menus & inline confirm
  const [openCatMenu, setOpenCatMenu] = useState<string>('');
  const [openRowMenuId, setOpenRowMenuId] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string>('');
  const [confirmDeleteCat, setConfirmDeleteCat] = useState<string>('');
  const [renameCatModal, setRenameCatModal] = useState<{ oldName: string; newName: string } | null>(
    null
  );

  // Expense multi-tab editor modal
  const [editorState, setEditorState] = useState<{
    open: boolean;
    defaultCat?: string;
    initialExpense?: { raw: ExpenseRecord; asNewClone?: boolean } | null;
  }>({ open: false, initialExpense: null });

  // Employee Advance Modal
  const [advanceModalOpen, setAdvanceModalOpen] = useState(false);
  const [advEmpId, setAdvEmpId] = useState('');
  const [advCustomName, setAdvCustomName] = useState('');
  const [advDate, setAdvDate] = useState(todayStr());
  const [advAmount, setAdvAmount] = useState('');
  const [advPayMethod, setAdvPayMethod] = useState('Cash');
  const [advNote, setAdvNote] = useState('');
  const [passcodeChallenge, setPasscodeChallenge] = useState<{
    title: string;
    description: string;
    actionLabel: string;
    run: () => void;
  } | null>(null);

  useEffect(() => {
    if (openNewTrigger > 0) {
      setEditorState({
        open: true,
        defaultCat: selectedCategory || undefined,
        initialExpense: null,
      });
    }
  }, [openNewTrigger, selectedCategory]);

  const firmExpenses = useMemo(
    () => biz.expenses.filter((e) => matchesFirmFilter(e, firmFilter, firms)),
    [biz.expenses, firmFilter, firms]
  );

  // All merged categories with totals
  const categoryStats = useMemo(() => {
    const totals = new Map<string, number>();
    const counts = new Map<string, number>();
    const ordered: string[] = [];

    const registerCat = (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      if (!totals.has(clean)) {
        totals.set(clean, 0);
        counts.set(clean, 0);
        ordered.push(clean);
      }
    };

    // Put categories that already have expenses or user-saved custom categories first, then defaults
    firmExpenses.forEach((e) => registerCat(e.category));
    (biz.expenseCategories || []).forEach(registerCat);
    DEFAULT_EXPENSE_CATEGORIES.forEach(registerCat);

    firmExpenses.forEach((e) => {
      const clean = (e.category || '').trim() || 'Other';
      totals.set(clean, (totals.get(clean) || 0) + (Number(e.amount) || 0));
      counts.set(clean, (counts.get(clean) || 0) + 1);
    });

    return ordered.map((name) => ({
      name,
      total: totals.get(name) || 0,
      count: counts.get(name) || 0,
    }));
  }, [firmExpenses, biz.expenseCategories]);

  // Default selected category
  useEffect(() => {
    if (!selectedCategory || !categoryStats.some((c) => c.name === selectedCategory)) {
      const firstWithData = categoryStats.find((c) => c.count > 0) || categoryStats[0];
      if (firstWithData) setSelectedCategory(firstWithData.name);
    }
  }, [categoryStats, selectedCategory]);

  const filteredCategories = useMemo(() => {
    const q = leftSearch.trim().toLowerCase();
    if (!q) return categoryStats;
    return categoryStats.filter((c) => c.name.toLowerCase().includes(q));
  }, [categoryStats, leftSearch]);

  // Items aggregation across all expenses
  const itemStats = useMemo(() => {
    const map = new Map<string, { name: string; total: number; count: number }>();
    firmExpenses.forEach((exp) => {
      if (exp.lines && exp.lines.length > 0) {
        exp.lines.forEach((line) => {
          const itemName = (line.name || exp.note || exp.category || 'Expense Item').trim();
          const prev = map.get(itemName) || { name: itemName, total: 0, count: 0 };
          prev.total += Number(line.total) || 0;
          prev.count += 1;
          map.set(itemName, prev);
        });
      } else {
        const itemName = (exp.note || exp.category || 'Expense Item').trim();
        const prev = map.get(itemName) || { name: itemName, total: 0, count: 0 };
        prev.total += Number(exp.amount) || 0;
        prev.count += 1;
        map.set(itemName, prev);
      }
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [firmExpenses]);

  useEffect(() => {
    if (activeTab === 'items' && (!selectedItemName || !itemStats.some((i) => i.name === selectedItemName))) {
      if (itemStats[0]) setSelectedItemName(itemStats[0].name);
    }
  }, [activeTab, itemStats, selectedItemName]);

  const filteredItems = useMemo(() => {
    const q = leftSearch.trim().toLowerCase();
    if (!q) return itemStats;
    return itemStats.filter((i) => i.name.toLowerCase().includes(q));
  }, [itemStats, leftSearch]);

  // Rows for right-hand table
  const visibleRows = useMemo(() => {
    let base: ExpenseRecord[] = [];
    if (activeTab === 'category') {
      base = firmExpenses.filter(
        (e) => (e.category || '').trim() === selectedCategory
      );
    } else {
      base = firmExpenses.filter((e) => {
        if (!selectedItemName) return true;
        if (e.lines && e.lines.length > 0) {
          return e.lines.some((l) => (l.name || '').trim() === selectedItemName);
        }
        return (e.note || e.category || '').trim() === selectedItemName;
      });
    }

    const q = tableSearch.trim().toLowerCase();
    if (q) {
      base = base.filter((e) => {
        const { itemNames } = getExpenseItemSummary(e);
        return (
          (e.expNo || '').toLowerCase().includes(q) ||
          e.date.toLowerCase().includes(q) ||
          (e.partyName || '').toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          itemNames.toLowerCase().includes(q) ||
          String(e.amount).includes(q)
        );
      });
    }

    return [...base].sort((a, b) => b.date.localeCompare(a.date));
  }, [activeTab, firmExpenses, selectedCategory, selectedItemName, tableSearch]);

  const rightHeaderTotal = useMemo(
    () => visibleRows.reduce((s, e) => s + (Number(e.amount) || 0), 0),
    [visibleRows]
  );

  const handleDeleteExpense = (exp: ExpenseRecord) => {
    onUpdateBiz((b) => applyDeleteExpenseFromBiz(b, exp, uid));
    setConfirmDeleteId('');
    setOpenRowMenuId('');
  };

  const handleMarkPaid = (exp: ExpenseRecord) => {
    onUpdateBiz((b) => ({
      ...b,
      expenses: b.expenses.map((x) =>
        x.id === exp.id
          ? {
              ...x,
              status: 'Paid',
              paidAmount: x.amount,
              payMode: 'cash',
            }
          : x
      ),
    }));
    setOpenRowMenuId('');
  };

  const handleRenameCategorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameCatModal) return;
    const oldName = renameCatModal.oldName;
    const newName = renameCatModal.newName.trim();
    if (!newName || newName === oldName) {
      setRenameCatModal(null);
      return;
    }
    onUpdateBiz((b) => {
      const existingCats = b.expenseCategories || [];
      const nextCats = existingCats.map((c) => (c === oldName ? newName : c));
      if (!nextCats.includes(newName)) nextCats.push(newName);
      return {
        ...b,
        expenseCategories: nextCats,
        expenses: b.expenses.map((x) => (x.category === oldName ? { ...x, category: newName } : x)),
      };
    });
    if (selectedCategory === oldName) setSelectedCategory(newName);
    setRenameCatModal(null);
  };

  const handleDeleteCategory = (catName: string) => {
    onUpdateBiz((b) => ({
      ...b,
      expenseCategories: (b.expenseCategories || []).filter((c) => c !== catName),
      expenses: b.expenses.filter((x) => x.category !== catName),
    }));
    setConfirmDeleteCat('');
    setOpenCatMenu('');
  };

  const handleExportCsv = () => {
    const header = ['Exp No', 'Date', 'Category', 'Party Name', 'Item Name', 'Qty', 'Amount', 'Balance'];
    const rows = visibleRows.map((exp, idx) => {
      const { itemNames, totalQty } = getExpenseItemSummary(exp);
      const bal = getExpenseBalance(exp);
      return [
        exp.expNo || String(100 + idx + 1),
        formatDisplayDate(exp.date),
        exp.category,
        exp.partyName || 'Cash Expense',
        itemNames,
        String(totalQty),
        exp.amount.toFixed(2),
        bal.toFixed(2),
      ];
    });
    const csv = [header, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expenses-${activeTab === 'category' ? selectedCategory || 'all' : selectedItemName || 'items'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveAdvance = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(advAmount) || 0;
    if (amt <= 0) return;
    const emp = biz.employees.find((em) => em.id === advEmpId);
    const staffName = emp?.name || advCustomName.trim() || 'Employee';
    const nextNo = String(100 + biz.expenses.length + 1);
    const defaultFirm = getDefaultFirm(biz);
    const exp: ExpenseRecord = {
      id: uid(),
      expNo: nextNo,
      date: advDate || todayStr(),
      time: nowTimeStr(),
      firmId: defaultFirm.id,
      firmName: defaultFirm.name,
      category: 'General Employee Expense',
      partyId: '',
      partyName: staffName,
      payMode: 'cash',
      amount: amt,
      paidAmount: amt,
      status: 'Paid',
      note: advNote.trim() || `Employee Advance - ${staffName}`,
      lines: [
        {
          itemId: '',
          name: `Advance: ${staffName}`,
          qty: 1,
          unit: 'PCS',
          price: amt,
          total: amt,
        },
      ],
      paymentSplits: [{ id: uid(), method: advPayMethod, amount: amt }],
    };
    onSaveExpense(exp, false, false);
    setAdvanceModalOpen(false);
    setAdvAmount('');
    setAdvNote('');
    setAdvCustomName('');
    setSelectedCategory('General Employee Expense');
    setActiveTab('category');
  };

  return (
    <div className="space-y-3">
      {/* TOP TABS ROW (CATEGORY / ITEMS) */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        <div className="grid grid-cols-2 border-b border-slate-200">
          <button
            type="button"
            onClick={() => {
              setActiveTab('category');
              setTableSearch('');
            }}
            className={`py-3 text-xs font-bold tracking-wide uppercase transition-colors cursor-pointer ${
              activeTab === 'category'
                ? 'text-indigo-700 border-b-2 border-indigo-600 bg-indigo-50/40'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            CATEGORY
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('items');
              setTableSearch('');
            }}
            className={`py-3 text-xs font-bold tracking-wide uppercase transition-colors cursor-pointer ${
              activeTab === 'items'
                ? 'text-indigo-700 border-b-2 border-indigo-600 bg-indigo-50/40'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            ITEMS
          </button>
        </div>

        <div className="px-4 py-2 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <select
              value={firmFilter}
              onChange={(e) => setFirmFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 cursor-pointer focus:outline-none focus:border-indigo-500 max-w-[190px]"
              title="Filter Expenses by Firm"
            >
              <option value="all">All Firms</option>
              {firms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              setAdvEmpId(biz.employees[0]?.id || '');
              setAdvDate(todayStr());
              setAdvAmount('');
              setAdvNote('');
              setAdvPayMethod('Cash');
              setAdvanceModalOpen(true);
            }}
            className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <UserPlus className="w-3.5 h-3.5 text-slate-600" />
            <span>Employee Advance</span>
          </button>
        </div>
      </div>

      {/* MAIN SPLIT PANEL */}
      <div className="flex flex-col lg:flex-row gap-4 items-stretch min-h-[540px]">
        {/* LEFT SIDEBAR: CATEGORIES OR ITEMS */}
        <div className="w-full lg:w-72 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden shrink-0">
          <div className="p-3 border-b border-slate-100 flex items-center justify-between gap-2">
            {showLeftSearch ? (
              <div className="flex-1 flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={leftSearch}
                  onChange={(e) => setLeftSearch(e.target.value)}
                  placeholder={activeTab === 'category' ? 'Search category...' : 'Search item...'}
                  className="w-full text-xs bg-transparent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setLeftSearch('');
                    setShowLeftSearch(false);
                  }}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowLeftSearch(true)}
                title="Search"
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setEditorState({
                  open: true,
                  defaultCat:
                    activeTab === 'category' && selectedCategory ? selectedCategory : undefined,
                  initialExpense: null,
                })
              }
              className="px-3.5 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" /> Add Expense
            </button>
          </div>

          <div className="flex-1 overflow-y-auto max-h-[560px] divide-y divide-slate-100">
            {activeTab === 'category' ? (
              filteredCategories.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">No category found</div>
              ) : (
                filteredCategories.map((cat) => {
                  const isActive = selectedCategory === cat.name;
                  return (
                    <div
                      key={cat.name}
                      onClick={() => {
                        setSelectedCategory(cat.name);
                        setOpenCatMenu('');
                      }}
                      className={`relative px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-indigo-50 text-slate-900 font-bold ring-1 ring-inset ring-indigo-200'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className="truncate flex-1 leading-snug">{cat.name}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono-num font-semibold text-slate-900">
                          {formatCurrency(biz.currency, cat.total).replace('.00', '')}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteCat('');
                            setOpenCatMenu((prev) => (prev === cat.name ? '' : cat.name));
                          }}
                          className="p-1 rounded hover:bg-black/5 text-slate-500 cursor-pointer"
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {openCatMenu === cat.name && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-3 top-10 z-30 w-44 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 text-xs font-normal"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setOpenCatMenu('');
                              setEditorState({
                                open: true,
                                defaultCat: cat.name,
                                initialExpense: null,
                              });
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 text-slate-700 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 text-indigo-600" /> Add Expense Here
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenCatMenu('');
                              setRenameCatModal({ oldName: cat.name, newName: cat.name });
                            }}
                            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 text-slate-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-slate-500" /> Rename Category
                          </button>
                          {confirmDeleteCat === cat.name ? (
                            <div className="px-3 py-2 bg-rose-50 flex items-center justify-between gap-1">
                              <span className="text-[11px] font-semibold text-rose-700">Delete?</span>
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCategory(cat.name)}
                                  className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px] font-semibold cursor-pointer"
                                >
                                  Yes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCat('')}
                                  className="px-2 py-0.5 bg-white border border-slate-200 rounded text-[11px] cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCat(cat.name)}
                              className="w-full px-3 py-2 text-left hover:bg-rose-50 flex items-center gap-2 text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete Category
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )
            ) : filteredItems.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No expense items recorded yet. Click + Add Expense to record one.
              </div>
            ) : (
              filteredItems.map((it) => {
                const isActive = selectedItemName === it.name;
                return (
                  <button
                    key={it.name}
                    type="button"
                    onClick={() => setSelectedItemName(it.name)}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-left cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-indigo-50 text-slate-900 font-bold ring-1 ring-inset ring-indigo-200'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="truncate flex-1">{it.name}</span>
                    <span className="font-mono-num font-semibold text-slate-900 shrink-0">
                      {formatCurrency(biz.currency, it.total).replace('.00', '')}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT MAIN CONTENT: SELECTED CATEGORY OR ITEM TRANSACTIONS */}
        <div className="flex-1 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
              <h2 className="text-sm font-bold text-slate-900 uppercase truncate">
                {activeTab === 'category'
                  ? selectedCategory || 'All Expenses'
                  : selectedItemName || 'Expense Items'}
              </h2>

              <div className="relative flex-1 max-w-xs min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Search all columns..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-slate-500">
                {activeTab === 'category' ? 'Category' : 'Item'} &bull;{' '}
                <strong className="text-slate-700">{visibleRows.length} Items</strong>
              </span>
              <span className="text-slate-600">
                Total:{' '}
                <strong className="text-slate-900 font-mono-num">
                  {formatCurrency(biz.currency, rightHeaderTotal).replace('.00', '')}
                </strong>
              </span>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <th className="py-2.5 px-3 text-left font-semibold">EXP NO</th>
                  <th className="py-2.5 px-3 text-left font-semibold">DATE</th>
                  {activeTab === 'items' && (
                    <th className="py-2.5 px-3 text-left font-semibold">CATEGORY</th>
                  )}
                  <th className="py-2.5 px-3 text-left font-semibold">PARTY NAME</th>
                  <th className="py-2.5 px-3 text-left font-semibold">ITEM NAME</th>
                  <th className="py-2.5 px-3 text-right font-semibold">QTY</th>
                  <th className="py-2.5 px-3 text-right font-semibold">AMOUNT</th>
                  <th className="py-2.5 px-3 text-right font-semibold">BALANCE</th>
                  <th className="py-2.5 px-2 text-center font-semibold w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={activeTab === 'items' ? 9 : 8}
                      className="py-16 text-center text-slate-400"
                    >
                      <Wallet className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                      <div className="text-xs font-medium">
                        No expense records found here. Click{' '}
                        <strong className="text-indigo-600">+ Add Expense</strong> to create one.
                      </div>
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((exp, idx) => {
                    const { itemNames, totalQty } = getExpenseItemSummary(exp);
                    const bal = getExpenseBalance(exp);
                    const expNoDisplay = exp.expNo || String(100 + idx + 1);
                    return (
                      <tr
                        key={exp.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="py-2.5 px-3 font-mono-num font-semibold text-slate-800">
                          {expNoDisplay}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-slate-600">
                          {formatDisplayDate(exp.date)}
                        </td>
                        {activeTab === 'items' && (
                          <td className="py-2.5 px-3 font-semibold text-slate-700 uppercase">
                            {exp.category}
                          </td>
                        )}
                        <td className="py-2.5 px-3 font-bold text-slate-900 uppercase">
                          {exp.partyName || 'CASH EXPENSE'}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-900 uppercase">
                          {itemNames}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                          {totalQty}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold text-slate-900">
                          {formatCurrency(biz.currency, exp.amount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-slate-600">
                          {bal <= 0.01 ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Paid
                            </span>
                          ) : (
                            <div className="inline-flex flex-col items-end gap-0.5">
                              <span className="font-bold text-rose-600">
                                {formatCurrency(biz.currency, bal)}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[9px] font-semibold ${
                                  (exp.paidAmount || 0) > 0.01
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : 'bg-rose-50 text-rose-600 border border-rose-200'
                                }`}
                              >
                                {(exp.paidAmount || 0) > 0.01 ? 'Partial' : 'Unpaid'}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-center relative">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId('');
                              setOpenRowMenuId((prev) => (prev === exp.id ? '' : exp.id));
                            }}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {openRowMenuId === exp.id && (
                            <div className="absolute right-3 top-9 z-30 w-44 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 text-left text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRowMenuId('');
                                  const openEdit = () =>
                                    setEditorState({
                                      open: true,
                                      defaultCat: exp.category,
                                      initialExpense: { raw: exp, asNewClone: false },
                                    });
                                  if (isEditDeletePasscodeEnabled(biz)) {
                                    setPasscodeChallenge({
                                      title: 'Passcode Required to Edit Expense',
                                      description: `Enter your Edit / Delete passcode to edit ${exp.expNo || 'this expense'}.`,
                                      actionLabel: 'Unlock & Edit',
                                      run: openEdit,
                                    });
                                  } else {
                                    openEdit();
                                  }
                                }}
                                className="w-full px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2 text-slate-700 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-indigo-600" /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRowMenuId('');
                                  setEditorState({
                                    open: true,
                                    defaultCat: exp.category,
                                    initialExpense: { raw: exp, asNewClone: true },
                                  });
                                }}
                                className="w-full px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2 text-slate-700 cursor-pointer"
                              >
                                <FilePlus2 className="w-3.5 h-3.5 text-slate-500" /> Duplicate
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRowMenuId('');
                                  onPrintExpense(
                                    toPrintableInvoice(exp),
                                    'Expense Voucher',
                                    false
                                  );
                                }}
                                className="w-full px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2 text-slate-700 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 text-slate-500" /> Preview
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRowMenuId('');
                                  onPrintExpense(
                                    toPrintableInvoice(exp),
                                    'Expense Voucher',
                                    true
                                  );
                                }}
                                className="w-full px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2 text-slate-700 cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5 text-slate-500" /> Print
                              </button>
                              {bal > 0.01 && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkPaid(exp)}
                                  className="w-full px-3.5 py-2 hover:bg-emerald-50 flex items-center gap-2 text-emerald-700 font-semibold cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Mark Paid
                                </button>
                              )}
                              <div className="my-1 border-t border-slate-100" />
                              {confirmDeleteId === exp.id ? (
                                <div className="px-3.5 py-2 bg-rose-50 flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-rose-700">
                                    Confirm?
                                  </span>
                                  <div className="flex gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isEditDeletePasscodeEnabled(biz)) {
                                          setPasscodeChallenge({
                                            title: 'Passcode Required to Delete Expense',
                                            description: `Enter your Edit / Delete passcode to delete ${exp.expNo || 'this expense'}.`,
                                            actionLabel: 'Unlock & Delete',
                                            run: () => handleDeleteExpense(exp),
                                          });
                                        } else {
                                          handleDeleteExpense(exp);
                                        }
                                      }}
                                      className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px] font-semibold cursor-pointer"
                                    >
                                      Yes
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId('')}
                                      className="px-2 py-0.5 bg-white border border-slate-200 rounded text-[11px] cursor-pointer"
                                    >
                                      No
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(exp.id)}
                                  className="w-full px-3.5 py-2 hover:bg-rose-50 flex items-center gap-2 text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Delete
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* FULL MULTI-TAB EXPENSE EDITOR */}
      {editorState.open && (
        <SalesDocumentEditor
          biz={biz}
          docKind="expense"
          initialExpense={editorState.initialExpense}
          defaultExpenseCategory={editorState.defaultCat}
          defaultFirmId={firmFilter !== 'all' ? firmFilter : undefined}
          onUpdateBiz={onUpdateBiz}
          onClose={() => setEditorState({ open: false, initialExpense: null })}
          onOpenSettings={onOpenSettings}
          onSaveInvoiceRecord={(inv, printAfter, keepOpen) => {
            if (onSaveInvoice) {
              onSaveInvoice(inv, printAfter, keepOpen);
            } else {
              onUpdateBiz((b) => applySaveInvoiceToBiz(b, inv, uid));
            }
            if (!keepOpen) {
              setEditorState({ open: false, initialExpense: null });
            }
          }}
          onSaveSalesDocRecord={(docRec, printAfter, keepOpen) => {
            if (onSaveSalesDoc) {
              onSaveSalesDoc(docRec, printAfter, keepOpen);
            } else {
              onUpdateBiz((b) => applySaveSalesDocToBiz(b, docRec));
            }
            if (!keepOpen) {
              setEditorState({ open: false, initialExpense: null });
            }
          }}
          onSaveExpenseRecord={(exp, printAfter, keepOpen) => {
            onSaveExpense(exp, printAfter, keepOpen);
            if (!keepOpen) {
              setEditorState({ open: false, initialExpense: null });
            }
            if (exp.category) {
              setSelectedCategory(exp.category);
            }
          }}
        />
      )}

      {/* RENAME CATEGORY MODAL */}
      {renameCatModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleRenameCategorySubmit}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Rename Expense Category</h3>
              <button
                type="button"
                onClick={() => setRenameCatModal(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Category Name *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={renameCatModal.newName}
                onChange={(e) =>
                  setRenameCatModal((prev) => (prev ? { ...prev, newName: e.target.value } : null))
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameCatModal(null)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-[var(--app-primary)] text-white rounded-lg cursor-pointer"
              >
                Save Name
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EMPLOYEE ADVANCE MODAL */}
      {advanceModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAdvance}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Record Employee Advance</h3>
              <button
                type="button"
                onClick={() => setAdvanceModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              {biz.employees.length > 0 ? (
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Staff Member *</label>
                  <select
                    value={advEmpId}
                    onChange={(e) => setAdvEmpId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {biz.employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.role})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Employee Name *</label>
                  <input
                    type="text"
                    required
                    value={advCustomName}
                    onChange={(e) => setAdvCustomName(e.target.value)}
                    placeholder="Enter employee name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Date</label>
                  <input
                    type="date"
                    value={advDate}
                    onChange={(e) => setAdvDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Advance Amount *</label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    value={advAmount}
                    onChange={(e) => setAdvAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Paid From</label>
                <select
                  value={advPayMethod}
                  onChange={(e) => setAdvPayMethod(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Cash">Cash</option>
                  {biz.banks.length > 0 && (
                    <optgroup label="Banks / Accounts">
                      {biz.banks.map((bk) => (
                        <option key={bk.id} value={bk.name}>
                          {bk.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {(biz.pettyCashWallets || []).length > 0 && (
                    <optgroup label="Petty Cash Accounts">
                      {(biz.pettyCashWallets || []).map((wl) => {
                        const labelVal = getPettyCashSplitLabel(wl);
                        return (
                          <option key={wl.id} value={labelVal}>
                            {wl.name}
                          </option>
                        );
                      })}
                    </optgroup>
                  )}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Note</label>
                <input
                  type="text"
                  value={advNote}
                  onChange={(e) => setAdvNote(e.target.value)}
                  placeholder="Optional advance note"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdvanceModalOpen(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-[var(--app-primary)] text-white rounded-lg cursor-pointer"
              >
                Save Advance
              </button>
            </div>
          </form>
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
