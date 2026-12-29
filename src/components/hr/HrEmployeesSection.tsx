import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Building2,
  Check,
  CreditCard,
  Edit3,
  Eye,
  FileSpreadsheet,
  Link2,
  MoreHorizontal,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  EmployeeRecord,
  HrCustomFieldDef,
  HrExpenseClaimRecord,
  HrMasterConfig,
} from '../../types';
import { formatCurrency, todayStr, uid } from '../../data/store';

interface HrEmployeesSectionProps {
  biz: BusinessProfile;
  employees: EmployeeRecord[];
  claims: HrExpenseClaimRecord[];
  masters: HrMasterConfig;
  customFields: HrCustomFieldDef[];
  codePrefix: string;
  autoPostCompanyExpense: boolean;
  empSubTab: 'employees' | 'expenses';
  setEmpSubTab: (tab: 'employees' | 'expenses') => void;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

export const HrEmployeesSection: React.FC<HrEmployeesSectionProps> = ({
  biz,
  employees,
  claims,
  masters,
  customFields,
  codePrefix,
  autoPostCompanyExpense,
  empSubTab,
  setEmpSubTab,
  onUpdateBiz,
}) => {
  /* ---------------- EMPLOYEE CRUD ---------------- */
  const [empSearch, setEmpSearch] = useState('');
  const [empStatusFilter, setEmpStatusFilter] = useState<'all' | 'Active' | 'Inactive'>('all');
  const [actionMenuId, setActionMenuId] = useState<string | null>(null);
  const [empFormView, setEmpFormView] = useState<{
    mode: 'add' | 'edit' | 'view';
    draft: EmployeeRecord;
  } | null>(null);
  const [deleteEmpConfirm, setDeleteEmpConfirm] = useState<EmployeeRecord | null>(null);

  const nextEmpCode = () => {
    const num = employees.length + 1;
    return `${codePrefix}${String(num).padStart(3, '0')}`;
  };

  const openEmpForm = (mode: 'add' | 'edit' | 'view', emp?: EmployeeRecord) => {
    setActionMenuId(null);
    if (!emp || mode === 'add') {
      setEmpFormView({
        mode: 'add',
        draft: {
          id: uid(),
          code: '',
          name: '',
          role: masters.designations[0] || 'Staff',
          department: masters.departments[0] || 'Operations',
          platform: '',
          workLocation: '',
          phone: '',
          email: '',
          salary: 0,
          status: 'Active',
          joiningDate: todayStr(),
          cnicOrId: '',
          bankAccount: '',
          notes: '',
          documents: [],
          customValues: {},
          userId: '',
          password: '',
        },
      });
      return;
    }
    setEmpFormView({
      mode,
      draft: {
        ...emp,
        documents: (emp.documents || []).map((d) => ({ ...d })),
        customValues: { ...(emp.customValues || {}) },
      },
    });
  };

  const handleSaveEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empFormView) return;
    if (empFormView.mode === 'view') {
      setEmpFormView(null);
      return;
    }
    const d = empFormView.draft;
    if (!d.name.trim()) return;
    const cleaned: EmployeeRecord = {
      ...d,
      code: (d.code || '').trim() || nextEmpCode(),
      name: d.name.trim(),
      role: (d.role || '').trim(),
      department: (d.department || '').trim(),
      platform: (d.platform || '').trim() || undefined,
      workLocation: (d.workLocation || '').trim() || undefined,
      phone: (d.phone || '').trim(),
      email: (d.email || '').trim(),
      salary: Number(d.salary) || 0,
      status: d.status || 'Active',
      joiningDate: d.joiningDate || todayStr(),
      documents: (d.documents || []).filter((doc) => doc.docType.trim() || doc.docNumber.trim()),
    };

    onUpdateBiz((b) => {
      const exists = (b.employees || []).some((x) => x.id === cleaned.id);
      return {
        ...b,
        employees: exists
          ? (b.employees || []).map((x) => (x.id === cleaned.id ? cleaned : x))
          : [...(b.employees || []), cleaned],
      };
    });
    setEmpFormView(null);
  };

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return employees.filter((e) => {
      if (empStatusFilter !== 'all' && (e.status || 'Active') !== empStatusFilter) return false;
      if (q) {
        const hit =
          e.name.toLowerCase().includes(q) ||
          (e.code || '').toLowerCase().includes(q) ||
          (e.role || '').toLowerCase().includes(q) ||
          (e.platform || '').toLowerCase().includes(q) ||
          (e.workLocation || '').toLowerCase().includes(q) ||
          (e.phone || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [employees, empSearch, empStatusFilter]);

  /* ---------------- EXPENSES & CLAIMS STATE ---------------- */
  const nowDate = new Date();
  const monthStart = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-01`;
  const monthEndDate = new Date(nowDate.getFullYear(), nowDate.getMonth() + 1, 0);
  const monthEnd = `${monthEndDate.getFullYear()}-${String(monthEndDate.getMonth() + 1).padStart(2, '0')}-${String(monthEndDate.getDate()).padStart(2, '0')}`;

  const [expPeriod, setExpPeriod] = useState<'this_month' | 'last_month' | 'all' | 'custom'>('this_month');
  const [expEmpFilter, setExpEmpFilter] = useState<string>('all');
  const [expFrom, setExpFrom] = useState<string>(monthStart);
  const [expTo, setExpTo] = useState<string>(monthEnd);
  const [expSearch, setExpSearch] = useState<string>('');
  const [recordExpModal, setRecordExpModal] = useState<{
    editId?: string;
    entryType: 'company_paid' | 'staff_claim';
    employeeId: string;
    date: string;
    category: string;
    title: string;
    receiptNo: string;
    amount: number;
    payMode: string;
    postToAccounting: boolean;
    notes: string;
  } | null>(null);

  const [mapBillModalOpen, setMapBillModalOpen] = useState(false);
  const [mapBillSearch, setMapBillSearch] = useState('');
  const [mapBillForm, setMapBillForm] = useState<{
    sourceKey: string;
    employeeId: string;
    entryType: 'company_paid' | 'staff_claim';
    category: string;
    title: string;
    amount: number;
    status: 'Pending' | 'Settled';
    notes: string;
  }>({
    sourceKey: '',
    employeeId: employees[0]?.id || '',
    entryType: 'company_paid',
    category: 'CASH COUNTER',
    title: '',
    amount: 0,
    status: 'Settled',
    notes: '',
  });

  const [deleteClaimConfirm, setDeleteClaimConfirm] = useState<HrExpenseClaimRecord | null>(null);

  const allExpenseCategories = useMemo(() => {
    const merged = new Set<string>([
      'CASH COUNTER',
      ...(biz.expenseCategories || []),
      ...masters.expenseCategories,
    ]);
    return Array.from(merged);
  }, [biz.expenseCategories, masters.expenseCategories]);

  const handlePeriodChange = (next: 'this_month' | 'last_month' | 'all' | 'custom') => {
    setExpPeriod(next);
    const d = new Date();
    if (next === 'this_month') {
      const f = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      const t = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
      setExpFrom(f);
      setExpTo(t);
    } else if (next === 'last_month') {
      const start = new Date(d.getFullYear(), d.getMonth() - 1, 1);
      const end = new Date(d.getFullYear(), d.getMonth(), 0);
      setExpFrom(
        `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-01`
      );
      setExpTo(
        `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`
      );
    }
  };

  const filteredClaims = useMemo(() => {
    const q = expSearch.trim().toLowerCase();
    return claims.filter((c) => {
      if (expEmpFilter !== 'all' && c.employeeId !== expEmpFilter) return false;
      if (expPeriod !== 'all') {
        if (expFrom && c.date < expFrom) return false;
        if (expTo && c.date > expTo) return false;
      }
      if (q) {
        const hit =
          c.employeeName.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          (c.receiptNo || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [claims, expEmpFilter, expPeriod, expFrom, expTo, expSearch]);

  const expSummary = useMemo(() => {
    let total = 0;
    let companyPaid = 0;
    let staffClaims = 0;
    let pendingPayout = 0;
    let settledClosed = 0;
    for (const c of filteredClaims) {
      total += c.amount;
      if (c.entryType === 'company_paid') {
        companyPaid += c.amount;
        settledClosed += c.amount;
      } else {
        staffClaims += c.amount;
        if (c.status === 'Pending') pendingPayout += c.amount;
        else settledClosed += c.amount;
      }
    }
    return { total, companyPaid, staffClaims, pendingPayout, settledClosed };
  }, [filteredClaims]);

  const mappableAccountingBills = useMemo(() => {
    const mappedIds = new Set(claims.map((c) => c.mappedTxnId).filter(Boolean));
    const list: {
      key: string;
      id: string;
      source: 'expense' | 'purchase';
      date: string;
      refNo: string;
      category: string;
      label: string;
      amount: number;
    }[] = [];
    for (const ex of biz.expenses || []) {
      if (mappedIds.has(ex.id)) continue;
      list.push({
        key: `expense:${ex.id}`,
        id: ex.id,
        source: 'expense',
        date: ex.date,
        refNo: ex.expNo || `EXP-${ex.id.slice(-4).toUpperCase()}`,
        category: ex.category || 'Expense',
        label: ex.note || ex.category || 'Accounting Expense',
        amount: ex.amount,
      });
    }
    for (const inv of biz.invoices || []) {
      if (inv.type !== 'purchase' || inv.status === 'Cancelled' || mappedIds.has(inv.id)) continue;
      list.push({
        key: `purchase:${inv.id}`,
        id: inv.id,
        source: 'purchase',
        date: inv.date,
        refNo: inv.invNo,
        category: 'Purchase Bill',
        label: `Purchase Bill — ${inv.partyName}`,
        amount: inv.grandTotal,
      });
    }
    return list.sort((a, b) => b.date.localeCompare(a.date));
  }, [biz.expenses, biz.invoices, claims]);

  const filteredMappableBills = useMemo(() => {
    const q = mapBillSearch.trim().toLowerCase();
    if (!q) return mappableAccountingBills;
    return mappableAccountingBills.filter(
      (b) =>
        b.refNo.toLowerCase().includes(q) ||
        b.label.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.date.includes(q)
    );
  }, [mappableAccountingBills, mapBillSearch]);

  const handleSaveRecordExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recordExpModal) return;
    const emp = employees.find((x) => x.id === recordExpModal.employeeId);
    if (!emp || Number(recordExpModal.amount) <= 0 || !recordExpModal.title.trim()) return;

    const amt = Number(recordExpModal.amount);
    const isCompanyPaid = recordExpModal.entryType === 'company_paid';
    const isCredit = recordExpModal.payMode === 'UNPAID';
    const existingClaim = recordExpModal.editId
      ? claims.find((c) => c.id === recordExpModal.editId)
      : undefined;
    const claimId = existingClaim?.id || uid();
    const shouldCreateAcc = recordExpModal.postToAccounting && !existingClaim?.mappedTxnId;
    const accExpId =
      existingClaim?.accountingExpenseId || (shouldCreateAcc ? uid() : undefined);

    const entry: HrExpenseClaimRecord = {
      id: claimId,
      entryType: recordExpModal.entryType,
      employeeId: emp.id,
      employeeName: emp.name,
      date: recordExpModal.date || todayStr(),
      category: recordExpModal.category,
      description: recordExpModal.title.trim(),
      receiptNo: recordExpModal.receiptNo.trim() || undefined,
      amount: amt,
      status: isCompanyPaid ? 'Settled' : existingClaim?.status || 'Pending',
      settledOn: isCompanyPaid ? recordExpModal.date || todayStr() : existingClaim?.settledOn,
      payMode: isCompanyPaid && !isCredit ? recordExpModal.payMode : undefined,
      accountingExpenseId: accExpId,
      mappedTxnId: existingClaim?.mappedTxnId,
      mappedTxnRef: existingClaim?.mappedTxnRef,
      notes: recordExpModal.notes.trim() || undefined,
    };

    onUpdateBiz((b) => {
      let nextExpenses = b.expenses || [];
      let nextBanks = b.banks || [];
      let nextBankTxns = b.bankTransactions || [];

      if (shouldCreateAcc && accExpId) {
        const expStatus = isCredit ? 'Unpaid' : 'Paid';
        const accObj = {
          id: accExpId,
          expNo: entry.receiptNo || `HR-${claimId.slice(-4).toUpperCase()}`,
          date: entry.date,
          category: `HR: ${entry.category}`,
          amount: amt,
          paidAmount: isCredit ? 0 : amt,
          status: expStatus as 'Paid' | 'Unpaid',
          payMode: (isCredit ? 'credit' : 'cash') as 'cash' | 'credit',
          paymentSplits: isCredit
            ? []
            : [{ id: uid(), method: recordExpModal.payMode || 'Cash', amount: amt }],
          note: `${entry.description} (${emp.name})`,
        };
        const existsAcc = nextExpenses.some((x) => x.id === accExpId);
        nextExpenses = existsAcc
          ? nextExpenses.map((x) => (x.id === accExpId ? { ...x, ...accObj } : x))
          : [...nextExpenses, accObj];

        if (!existingClaim && !isCredit && recordExpModal.payMode) {
          const bank = nextBanks.find((bk) => bk.name === recordExpModal.payMode);
          if (bank) {
            nextBanks = nextBanks.map((bk) =>
              bk.id === bank.id ? { ...bk, balance: Number((bk.balance - amt).toFixed(2)) } : bk
            );
            nextBankTxns = [
              ...nextBankTxns,
              {
                id: uid(),
                bankId: bank.id,
                date: entry.date,
                type: 'Adjust Bank Balance',
                details: `HR Expense (${emp.name}): ${entry.category}`,
                counterparty: emp.name,
                amount: -amt,
              },
            ];
          }
        }
      }

      const existsClaim = (b.hrExpenseClaims || []).some((c) => c.id === entry.id);
      return {
        ...b,
        hrExpenseClaims: existsClaim
          ? (b.hrExpenseClaims || []).map((c) => (c.id === entry.id ? entry : c))
          : [entry, ...(b.hrExpenseClaims || [])],
        expenses: nextExpenses,
        banks: nextBanks,
        bankTransactions: nextBankTxns,
      };
    });

    setRecordExpModal(null);
  };

  const handleSettleStaffClaim = (claim: HrExpenseClaimRecord, payModeName?: string) => {
    const chosenPayMode = payModeName || biz.banks[0]?.name || 'Cash Counter';
    const settleDate = todayStr();
    const accExpId = claim.accountingExpenseId || uid();

    onUpdateBiz((b) => {
      let nextExpenses = b.expenses || [];
      let nextBanks = b.banks || [];
      let nextBankTxns = b.bankTransactions || [];

      if (autoPostCompanyExpense && !claim.mappedTxnId) {
        const accObj = {
          id: accExpId,
          expNo: claim.receiptNo || `CLM-${claim.id.slice(-4).toUpperCase()}`,
          date: settleDate,
          category: `Staff Claim: ${claim.category}`,
          amount: claim.amount,
          paidAmount: claim.amount,
          status: 'Paid' as const,
          payMode: 'cash' as const,
          paymentSplits: [{ id: uid(), method: chosenPayMode, amount: claim.amount }],
          note: `Staff Claim Payout — ${claim.employeeName}: ${claim.description}`,
        };
        const hasAcc = nextExpenses.some((x) => x.id === accExpId);
        nextExpenses = hasAcc
          ? nextExpenses.map((x) => (x.id === accExpId ? { ...x, ...accObj } : x))
          : [...nextExpenses, accObj];

        const bank = nextBanks.find((bk) => bk.name === chosenPayMode);
        if (bank) {
          nextBanks = nextBanks.map((bk) =>
            bk.id === bank.id
              ? { ...bk, balance: Number((bk.balance - claim.amount).toFixed(2)) }
              : bk
          );
          nextBankTxns = [
            ...nextBankTxns,
            {
              id: uid(),
              bankId: bank.id,
              date: settleDate,
              type: 'Adjust Bank Balance',
              details: `Staff Claim Settled (${claim.employeeName})`,
              counterparty: claim.employeeName,
              amount: -claim.amount,
            },
          ];
        }
      }

      return {
        ...b,
        hrExpenseClaims: (b.hrExpenseClaims || []).map((c) =>
          c.id === claim.id
            ? {
                ...c,
                status: 'Settled',
                settledOn: settleDate,
                payMode: chosenPayMode,
                accountingExpenseId: autoPostCompanyExpense && !claim.mappedTxnId ? accExpId : c.accountingExpenseId,
              }
            : c
        ),
        expenses: nextExpenses,
        banks: nextBanks,
        bankTransactions: nextBankTxns,
      };
    });
  };

  const handleMapExistingBill = (e: React.FormEvent) => {
    e.preventDefault();
    const target = mappableAccountingBills.find((b) => b.key === mapBillForm.sourceKey);
    const emp = employees.find((x) => x.id === mapBillForm.employeeId);
    if (!target || !emp || !mapBillForm.title.trim()) return;

    const amt = Number(mapBillForm.amount) || target.amount;
    const entry: HrExpenseClaimRecord = {
      id: uid(),
      entryType: mapBillForm.entryType,
      employeeId: emp.id,
      employeeName: emp.name,
      date: target.date,
      category: mapBillForm.category,
      description: mapBillForm.title.trim(),
      receiptNo: target.refNo,
      amount: amt,
      status: mapBillForm.status,
      settledOn: mapBillForm.status === 'Settled' ? todayStr() : undefined,
      mappedTxnId: target.id,
      mappedTxnRef: target.refNo,
      notes: mapBillForm.notes.trim() || undefined,
    };

    onUpdateBiz((b) => ({
      ...b,
      hrExpenseClaims: [entry, ...(b.hrExpenseClaims || [])],
    }));
    setMapBillModalOpen(false);
  };

  const handleExportClaimsCSV = () => {
    const header = [
      'Date',
      'Type',
      'Employee',
      'Category',
      'Description',
      'Receipt No',
      'Amount',
      'Status',
    ];
    const rows = filteredClaims.map((c) => [
      c.date,
      c.entryType === 'company_paid' ? 'Company-Paid' : 'Reimbursable',
      c.employeeName,
      c.category,
      `"${c.description.replace(/"/g, '""')}"`,
      c.receiptNo || '',
      c.amount.toFixed(2),
      c.status,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `hr-expenses-claims-${todayStr()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  /* -------------------- FULL-PAGE ADD / EDIT / VIEW EMPLOYEE FORM -------------------- */
  if (empFormView) {
    const isView = empFormView.mode === 'view';
    const draft = empFormView.draft;
    const activePlatforms = (masters.platforms || []).filter((p) => p.status === 'Active');
    const activeLocations = (masters.workLocations || []).filter((l) => l.status === 'Active');

    return (
      <form onSubmit={handleSaveEmployee} className="space-y-5 max-w-4xl">
        {/* Top Action Bar matching screenshot */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => setEmpFormView(null)}
              className="mt-1 p-1.5 rounded-lg text-slate-600 hover:bg-slate-200/70 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {empFormView.mode === 'add'
                  ? 'Add Employee'
                  : empFormView.mode === 'edit'
                    ? `Edit Employee — ${draft.name}`
                    : `Employee Profile — ${draft.name}`}
              </h2>
              <p className="text-xs text-slate-500">
                {empFormView.mode === 'add'
                  ? 'Enter basic details to add a new employee to the system'
                  : 'Update employee details, compensation, and compliance documents'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEmpFormView(null)}
              className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer shadow-xs"
            >
              {isView ? 'Close' : 'Cancel'}
            </button>
            {!isView && (
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {empFormView.mode === 'add' ? 'Create Employee' : 'Save Changes'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Employee Details Card (Exact fields from screenshot 4) */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4 text-xs">
          <h3 className="text-sm font-bold text-slate-900">Employee Details</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">Employee Code</label>
              <input
                type="text"
                disabled={isView}
                value={draft.code || ''}
                onChange={(e) =>
                  setEmpFormView((p) => p && { ...p, draft: { ...p.draft, code: e.target.value } })
                }
                placeholder={`Auto-generated if empty (e.g., ${nextEmpCode()})`}
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl font-mono-num focus:outline-none focus:border-indigo-600"
              />
              <p className="text-[11px] text-slate-500 mt-1">Leave blank to auto-generate</p>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">Full Name *</label>
              <input
                type="text"
                required
                disabled={isView}
                value={draft.name}
                onChange={(e) =>
                  setEmpFormView((p) => p && { ...p, draft: { ...p.draft, name: e.target.value } })
                }
                placeholder="Enter full name"
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-600"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">Joining Date</label>
              <input
                type="date"
                disabled={isView}
                value={draft.joiningDate || ''}
                onChange={(e) =>
                  setEmpFormView(
                    (p) => p && { ...p, draft: { ...p.draft, joiningDate: e.target.value } }
                  )
                }
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl font-mono-num focus:outline-none focus:border-indigo-600"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Required to activate the employee (used for pro-rated payroll)
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">Platform</label>
              <select
                disabled={isView}
                value={draft.platform || ''}
                onChange={(e) =>
                  setEmpFormView(
                    (p) => p && { ...p, draft: { ...p.draft, platform: e.target.value } }
                  )
                }
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-indigo-600"
              >
                <option value="">None</option>
                {draft.platform &&
                  !activePlatforms.some((pl) => pl.name === draft.platform) && (
                    <option value={draft.platform}>{draft.platform}</option>
                  )}
                {activePlatforms.map((pl) => (
                  <option key={pl.id} value={pl.name}>
                    {pl.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">Work Location</label>
              <select
                disabled={isView}
                value={draft.workLocation || ''}
                onChange={(e) =>
                  setEmpFormView(
                    (p) => p && { ...p, draft: { ...p.draft, workLocation: e.target.value } }
                  )
                }
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-indigo-600"
              >
                <option value="">None</option>
                {draft.workLocation &&
                  !activeLocations.some((wl) => wl.name === draft.workLocation) && (
                    <option value={draft.workLocation}>{draft.workLocation}</option>
                  )}
                {activeLocations.map((wl) => (
                  <option key={wl.id} value={wl.name}>
                    {wl.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">
                Monthly Base Salary ({biz.currency})
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                disabled={isView}
                value={draft.salary || ''}
                onChange={(e) =>
                  setEmpFormView(
                    (p) => p && { ...p, draft: { ...p.draft, salary: Number(e.target.value) } }
                  )
                }
                placeholder="0.00"
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl font-mono-num focus:outline-none focus:border-indigo-600"
              />
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Role, Department, Contact, Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">
                Designation / Role
              </label>
              <select
                disabled={isView}
                value={draft.role}
                onChange={(e) =>
                  setEmpFormView((p) => p && { ...p, draft: { ...p.draft, role: e.target.value } })
                }
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white"
              >
                {!masters.designations.includes(draft.role) && draft.role && (
                  <option value={draft.role}>{draft.role}</option>
                )}
                {masters.designations.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">Department</label>
              <select
                disabled={isView}
                value={draft.department || ''}
                onChange={(e) =>
                  setEmpFormView(
                    (p) => p && { ...p, draft: { ...p.draft, department: e.target.value } }
                  )
                }
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white"
              >
                <option value="">Select Department</option>
                {masters.departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">Status</label>
              <select
                disabled={isView}
                value={draft.status || 'Active'}
                onChange={(e) =>
                  setEmpFormView(
                    (p) =>
                      p && {
                        ...p,
                        draft: {
                          ...p.draft,
                          status: e.target.value as 'Active' | 'Inactive',
                        },
                      }
                  )
                }
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">Phone / Contact</label>
              <input
                type="text"
                disabled={isView}
                value={draft.phone}
                onChange={(e) =>
                  setEmpFormView(
                    (p) => p && { ...p, draft: { ...p.draft, phone: e.target.value } }
                  )
                }
                placeholder="Phone number"
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl font-mono-num"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">Email</label>
              <input
                type="email"
                disabled={isView}
                value={draft.email || ''}
                onChange={(e) =>
                  setEmpFormView(
                    (p) => p && { ...p, draft: { ...p.draft, email: e.target.value } }
                  )
                }
                placeholder="Email address"
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">
                Bank Account / IBAN
              </label>
              <input
                type="text"
                disabled={isView}
                value={draft.bankAccount || ''}
                onChange={(e) =>
                  setEmpFormView(
                    (p) => p && { ...p, draft: { ...p.draft, bankAccount: e.target.value } }
                  )
                }
                placeholder="Salary payout account"
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl font-mono-num"
              />
            </div>
          </div>

          {/* Dynamic Custom HR Fields */}
          {customFields.filter((cf) => cf.active).length > 0 && (
            <>
              <hr className="border-slate-100" />
              <div className="space-y-2.5">
                <div className="font-bold text-slate-800">Custom HR Fields</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {customFields
                    .filter((cf) => cf.active)
                    .map((cf) => {
                      const val = draft.customValues?.[cf.id] || '';
                      return (
                        <div key={cf.id}>
                          <label className="block font-semibold text-slate-700 mb-1">
                            {cf.label}
                            {cf.required ? ' *' : ''}
                          </label>
                          {cf.fieldType === 'select' ? (
                            <select
                              disabled={isView}
                              required={cf.required}
                              value={val}
                              onChange={(e) =>
                                setEmpFormView(
                                  (p) =>
                                    p && {
                                      ...p,
                                      draft: {
                                        ...p.draft,
                                        customValues: {
                                          ...(p.draft.customValues || {}),
                                          [cf.id]: e.target.value,
                                        },
                                      },
                                    }
                                )
                              }
                              className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white"
                            >
                              <option value="">Select</option>
                              {(cf.options || []).map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type={cf.fieldType}
                              disabled={isView}
                              required={cf.required}
                              value={val}
                              onChange={(e) =>
                                setEmpFormView(
                                  (p) =>
                                    p && {
                                      ...p,
                                      draft: {
                                        ...p.draft,
                                        customValues: {
                                          ...(p.draft.customValues || {}),
                                          [cf.id]: e.target.value,
                                        },
                                      },
                                    }
                                )
                              }
                              className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl"
                            />
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            </>
          )}

          {/* Compliance Documents */}
          <hr className="border-slate-100" />
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="font-bold text-slate-800">
                Documents &amp; Expiry Tracking (CNIC / Visa / Passport)
              </div>
              {!isView && (
                <button
                  type="button"
                  onClick={() =>
                    setEmpFormView(
                      (p) =>
                        p && {
                          ...p,
                          draft: {
                            ...p.draft,
                            documents: [
                              ...(p.draft.documents || []),
                              {
                                id: uid(),
                                docType: masters.documentTypes[0] || 'CNIC / National ID',
                                docNumber: '',
                                issueDate: '',
                                expiryDate: '',
                              },
                            ],
                          },
                        }
                    )
                  }
                  className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold rounded-lg cursor-pointer"
                >
                  + Add Document
                </button>
              )}
            </div>

            {(draft.documents || []).length === 0 ? (
              <div className="text-slate-400 text-[11px]">
                No documents attached. Add Passport / Visa / CNIC expiry dates to monitor alerts
                on HR Dashboard.
              </div>
            ) : (
              <div className="space-y-2">
                {(draft.documents || []).map((doc, idx) => (
                  <div
                    key={doc.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-50 border border-slate-200 rounded-xl p-2"
                  >
                    <select
                      disabled={isView}
                      value={doc.docType}
                      onChange={(e) =>
                        setEmpFormView(
                          (p) =>
                            p && {
                              ...p,
                              draft: {
                                ...p.draft,
                                documents: (p.draft.documents || []).map((d, i) =>
                                  i === idx ? { ...d, docType: e.target.value } : d
                                ),
                              },
                            }
                        )
                      }
                      className="sm:col-span-4 px-2 py-1.5 text-slate-900 border border-slate-200 rounded-lg bg-white"
                    >
                      {masters.documentTypes.map((dt) => (
                        <option key={dt} value={dt}>
                          {dt}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      disabled={isView}
                      value={doc.docNumber}
                      onChange={(e) =>
                        setEmpFormView(
                          (p) =>
                            p && {
                              ...p,
                              draft: {
                                ...p.draft,
                                documents: (p.draft.documents || []).map((d, i) =>
                                  i === idx ? { ...d, docNumber: e.target.value } : d
                                ),
                              },
                            }
                        )
                      }
                      placeholder="Doc Number"
                      className="sm:col-span-4 px-2 py-1.5 text-slate-900 border border-slate-200 rounded-lg font-mono-num"
                    />
                    <input
                      type="date"
                      disabled={isView}
                      value={doc.expiryDate || ''}
                      onChange={(e) =>
                        setEmpFormView(
                          (p) =>
                            p && {
                              ...p,
                              draft: {
                                ...p.draft,
                                documents: (p.draft.documents || []).map((d, i) =>
                                  i === idx ? { ...d, expiryDate: e.target.value } : d
                                ),
                              },
                            }
                        )
                      }
                      title="Expiry Date"
                      className="sm:col-span-3 px-2 py-1.5 text-slate-900 border border-slate-200 rounded-lg font-mono-num"
                    />
                    {!isView && (
                      <button
                        type="button"
                        onClick={() =>
                          setEmpFormView(
                            (p) =>
                              p && {
                                ...p,
                                draft: {
                                  ...p.draft,
                                  documents: (p.draft.documents || []).filter(
                                    (_, i) => i !== idx
                                  ),
                                },
                              }
                          )
                        }
                        className="sm:col-span-1 p-1 text-slate-400 hover:text-red-600 cursor-pointer text-center"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bottom Action Row matching screenshot */}
          <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEmpFormView(null)}
              className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
            >
              {isView ? 'Close' : 'Cancel'}
            </button>
            {!isView && (
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{empFormView.mode === 'add' ? 'Create' : 'Save Changes'}</span>
              </button>
            )}
          </div>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Employees</h2>
          <p className="text-xs text-slate-500">
            Manage your workforce, profiles, and employee expenses.
          </p>
        </div>
        {empSubTab === 'employees' && (
          <button
            type="button"
            onClick={() => openEmpForm('add')}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Add Employee</span>
          </button>
        )}
      </div>

      {/* Sub-Tabs matching screenshot */}
      <div className="inline-flex bg-slate-100 border border-slate-200 rounded-xl p-1 gap-1">
        <button
          type="button"
          onClick={() => setEmpSubTab('employees')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
            empSubTab === 'employees'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Employees ({employees.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setEmpSubTab('expenses')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
            empSubTab === 'expenses'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Banknote className="w-3.5 h-3.5" />
          <span>Expenses &amp; Claims</span>
        </button>
      </div>

      {empSubTab === 'employees' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search employees..."
                className="w-full pl-8 pr-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-600"
              />
            </div>
            <select
              value={empStatusFilter}
              onChange={(e) =>
                setEmpStatusFilter(e.target.value as 'all' | 'Active' | 'Inactive')
              }
              className="px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-lg text-slate-700 cursor-pointer"
            >
              <option value="all">All Status</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-visible shadow-xs">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4 text-left font-semibold">Code</th>
                  <th className="py-2.5 px-4 text-left font-semibold">Name</th>
                  <th className="py-2.5 px-4 text-left font-semibold">Platform / Location</th>
                  <th className="py-2.5 px-4 text-left font-semibold">Status</th>
                  <th className="py-2.5 px-4 text-left font-semibold">Joining Date</th>
                  <th className="py-2.5 px-4 text-right font-semibold">Salary</th>
                  <th className="py-2.5 px-4 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      No employees match your filter. Click &ldquo;+ Add Employee&rdquo; to add
                      staff.
                    </td>
                  </tr>
                ) : (
                  filteredEmployees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-num text-slate-600">{emp.code}</td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        <div>{emp.name}</div>
                        <div className="text-[11px] font-normal text-slate-500">
                          {emp.role || 'Staff'}
                          {emp.phone ? ` · ${emp.phone}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {[emp.platform, emp.workLocation].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                            (emp.status || 'Active') === 'Active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {emp.status || 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono-num text-slate-600">
                        {emp.joiningDate || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-800">
                        {formatCurrency(biz.currency, emp.salary)}
                      </td>
                      <td className="py-3 px-4 text-right relative">
                        <button
                          type="button"
                          onClick={() =>
                            setActionMenuId((cur) => (cur === emp.id ? null : emp.id))
                          }
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>

                        {actionMenuId === emp.id && (
                          <div className="absolute right-4 top-10 z-30 w-40 bg-white border border-slate-200 rounded-xl shadow-xl py-1 text-left">
                            <button
                              type="button"
                              onClick={() => openEmpForm('view', emp)}
                              className="w-full px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-500" />
                              <span>View Profile</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEmpForm('edit', emp)}
                              className="w-full px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-indigo-600" />
                              <span>Edit Employee</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActionMenuId(null);
                                onUpdateBiz((b) => ({
                                  ...b,
                                  employees: (b.employees || []).map((x) =>
                                    x.id === emp.id
                                      ? {
                                          ...x,
                                          status:
                                            (x.status || 'Active') === 'Active'
                                              ? 'Inactive'
                                              : 'Active',
                                        }
                                      : x
                                  ),
                                }));
                              }}
                              className="w-full px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                            >
                              <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                              <span>
                                {(emp.status || 'Active') === 'Active'
                                  ? 'Set Inactive'
                                  : 'Set Active'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActionMenuId(null);
                                setDeleteEmpConfirm(emp);
                              }}
                              className="w-full px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* -------------------- EXPENSES & CLAIMS TAB -------------------- */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Company investments (Visas, Medical, Tools) and staff out-of-pocket claims.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setExpSearch('')}
                className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const firstBill = mappableAccountingBills[0];
                  setMapBillSearch('');
                  setMapBillForm({
                    sourceKey: firstBill?.key || '',
                    employeeId: employees[0]?.id || '',
                    entryType: 'company_paid',
                    category: allExpenseCategories[0] || 'CASH COUNTER',
                    title: firstBill?.label.slice(0, 80) || '',
                    amount: firstBill?.amount || 0,
                    status: 'Settled',
                    notes: '',
                  });
                  setMapBillModalOpen(true);
                }}
                className="px-3 py-1.5 bg-white border border-indigo-200 hover:bg-indigo-50 text-indigo-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Map Existing Bill</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setRecordExpModal({
                    entryType: 'company_paid',
                    employeeId: employees[0]?.id || '',
                    date: todayStr(),
                    category: allExpenseCategories[0] || 'CASH COUNTER',
                    title: '',
                    receiptNo: '',
                    amount: 0,
                    payMode: biz.banks[0]?.name || 'UNPAID',
                    postToAccounting: autoPostCompanyExpense,
                    notes: '',
                  })
                }
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Record Expense</span>
              </button>
            </div>
          </div>

          {/* 5 Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 border-b-2 border-b-sky-500 rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                <span>Total Expenses</span>
                <span className="text-slate-400 font-normal lowercase">
                  {filteredClaims.length} entries
                </span>
              </div>
              <div className="text-base font-bold font-mono-num text-slate-900 mt-1.5">
                {formatCurrency(biz.currency, expSummary.total)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 border-b-2 border-b-cyan-500 rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                <span>Company-Paid</span>
                <span className="px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-700 text-[10px] font-semibold normal-case">
                  Direct Cost
                </span>
              </div>
              <div className="text-base font-bold font-mono-num text-slate-900 mt-1.5">
                {formatCurrency(biz.currency, expSummary.companyPaid)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 border-b-2 border-b-purple-500 rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                <span>Staff Claims</span>
                <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 text-[10px] font-semibold normal-case">
                  Out-of-Pocket
                </span>
              </div>
              <div className="text-base font-bold font-mono-num text-slate-900 mt-1.5">
                {formatCurrency(biz.currency, expSummary.staffClaims)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 border-b-2 border-b-amber-500 rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                <span>Pending Payout</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-semibold normal-case">
                  To Pay
                </span>
              </div>
              <div className="text-base font-bold font-mono-num text-amber-600 mt-1.5">
                {formatCurrency(biz.currency, expSummary.pendingPayout)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 border-b-2 border-b-emerald-500 rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                <span>Settled / Closed</span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-semibold normal-case">
                  Cleared
                </span>
              </div>
              <div className="text-base font-bold font-mono-num text-emerald-700 mt-1.5">
                {formatCurrency(biz.currency, expSummary.settledClosed)}
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2">
            <select
              value={expPeriod}
              onChange={(e) =>
                handlePeriodChange(
                  e.target.value as 'this_month' | 'last_month' | 'all' | 'custom'
                )
              }
              className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
            >
              <option value="this_month">This Month</option>
              <option value="last_month">Last Month</option>
              <option value="all">All Time</option>
              <option value="custom">Custom Dates</option>
            </select>

            <select
              value={expEmpFilter}
              onChange={(e) => setExpEmpFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
            >
              <option value="all">All Employees</option>
              {employees.map((em) => (
                <option key={em.id} value={em.id}>
                  {em.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={expFrom}
                onChange={(e) => {
                  setExpPeriod('custom');
                  setExpFrom(e.target.value);
                }}
                className="px-2 py-1.5 text-slate-900 border border-slate-200 rounded-lg text-xs font-mono-num"
              />
              <span className="text-slate-400">To</span>
              <input
                type="date"
                value={expTo}
                onChange={(e) => {
                  setExpPeriod('custom');
                  setExpTo(e.target.value);
                }}
                className="px-2 py-1.5 text-slate-900 border border-slate-200 rounded-lg text-xs font-mono-num"
              />
            </div>

            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={expSearch}
                onChange={(e) => setExpSearch(e.target.value)}
                placeholder="Search expenses, employee, receipt..."
                className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-600"
              />
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportClaimsCSV}
              className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
            <span className="text-[11px] text-slate-500 ml-1">
              Showing {filteredClaims.length} records
            </span>
          </div>

          {filteredClaims.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <CreditCard className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold text-slate-800">No expenses found</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                No employee expenses recorded for this period. Click &ldquo;+ Record Expense&rdquo;
                to add your first entry, or &ldquo;Map Existing Bill&rdquo; to link a bill from
                Accounting.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4 text-left font-semibold">Date</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Employee</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Type &amp; Category</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Description / Ref</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Amount</th>
                    <th className="py-2.5 px-4 text-left font-semibold">Status</th>
                    <th className="py-2.5 px-4 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredClaims.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono-num text-slate-600">{c.date}</td>
                      <td className="py-2.5 px-4 font-bold text-slate-900">{c.employeeName}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold mr-1.5 ${
                            c.entryType === 'company_paid'
                              ? 'bg-cyan-50 text-cyan-700'
                              : 'bg-purple-50 text-purple-700'
                          }`}
                        >
                          {c.entryType === 'company_paid' ? 'Company-Paid' : 'Reimbursable'}
                        </span>
                        <span className="text-slate-700">{c.category}</span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        <div className="font-medium text-slate-800">{c.description}</div>
                        {(c.receiptNo || c.mappedTxnRef) && (
                          <div className="text-[11px] font-mono-num text-slate-400">
                            Ref: {c.receiptNo || c.mappedTxnRef}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-bold text-slate-900">
                        {formatCurrency(biz.currency, c.amount)}
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            c.status === 'Settled'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                        {c.status === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => handleSettleStaffClaim(c)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-semibold cursor-pointer"
                          >
                            Settle Payout
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setRecordExpModal({
                              editId: c.id,
                              entryType: c.entryType,
                              employeeId: c.employeeId,
                              date: c.date,
                              category: c.category,
                              title: c.description,
                              receiptNo: c.receiptNo || '',
                              amount: c.amount,
                              payMode: c.payMode || 'UNPAID',
                              postToAccounting: Boolean(c.accountingExpenseId),
                              notes: c.notes || '',
                            })
                          }
                          className="p-1 text-slate-400 hover:text-indigo-600 cursor-pointer"
                          title="Edit Expense"
                        >
                          <Edit3 className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteClaimConfirm(c)}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          title="Delete Expense"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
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

      {/* ==================== RECORD / EDIT EMPLOYEE EXPENSE MODAL (Screenshot 6) ==================== */}
      {recordExpModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setRecordExpModal(null)}
        >
          <form
            onSubmit={handleSaveRecordExpense}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {recordExpModal.editId
                      ? 'Edit Employee Expense'
                      : 'Record Employee Expense'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Log direct company costs (Visa, Tools, Medical) or employee claims, with
                    automatic accounting bill generation.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRecordExpModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Expense Nature Cards */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                Expense Nature *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setRecordExpModal((p) => p && { ...p, entryType: 'company_paid' })
                  }
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    recordExpModal.entryType === 'company_paid'
                      ? 'border-cyan-500 bg-cyan-50/40 ring-1 ring-cyan-400'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-cyan-500 text-white flex items-center justify-center">
                        <Building2 className="w-4 h-4" />
                      </span>
                      <span className="font-bold text-slate-900">Company-Paid</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-cyan-100 text-cyan-800 text-[10px] font-semibold">
                      Direct Cost
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Direct company investment for employee (e.g. Visa, Medical, Tools, Laptop). No
                    reimbursement required.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setRecordExpModal((p) => p && { ...p, entryType: 'staff_claim' })
                  }
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    recordExpModal.entryType === 'staff_claim'
                      ? 'border-purple-500 bg-purple-50/40 ring-1 ring-purple-400'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-purple-600 text-white flex items-center justify-center">
                        <Users className="w-4 h-4" />
                      </span>
                      <span className="font-bold text-slate-900">Reimbursable</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-semibold">
                      Out-of-Pocket
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Employee spent out-of-pocket (e.g. Taxi, Client Meal, Fuel). Company will
                    reimburse staff.
                  </p>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Employee *</label>
                <select
                  required
                  value={recordExpModal.employeeId}
                  onChange={(e) =>
                    setRecordExpModal((p) => p && { ...p, employeeId: e.target.value })
                  }
                  className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">Search or select employee...</option>
                  {employees.map((em) => (
                    <option key={em.id} value={em.id}>
                      {em.name} ({em.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Expense Category *
                </label>
                <select
                  value={recordExpModal.category}
                  onChange={(e) =>
                    setRecordExpModal((p) => p && { ...p, category: e.target.value })
                  }
                  className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white"
                >
                  {allExpenseCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">
                    Expense Title / Reason *
                  </label>
                  <span className="text-[11px] text-slate-400">
                    {recordExpModal.title.length}/80
                  </span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={recordExpModal.title}
                  onChange={(e) =>
                    setRecordExpModal((p) => p && { ...p, title: e.target.value })
                  }
                  placeholder="e.g. 2-Year Visa Renewal, Client Lunch Meeting"
                  className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Amount ({biz.currency}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  min={0.01}
                  value={recordExpModal.amount || ''}
                  onChange={(e) =>
                    setRecordExpModal((p) => p && { ...p, amount: Number(e.target.value) })
                  }
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Expense Date *</label>
                <input
                  type="date"
                  required
                  value={recordExpModal.date}
                  onChange={(e) =>
                    setRecordExpModal((p) => p && { ...p, date: e.target.value })
                  }
                  className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl font-mono-num"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Method</label>
                <select
                  value={recordExpModal.payMode}
                  onChange={(e) =>
                    setRecordExpModal((p) => p && { ...p, payMode: e.target.value })
                  }
                  className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white"
                >
                  <option value="UNPAID">Unpaid / None (Credit)</option>
                  <option value="Cash Counter">Cash Counter</option>
                  {(biz.banks || []).map((bk) => (
                    <option key={bk.id} value={bk.name}>
                      {bk.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Receipt / Bill #</label>
                <input
                  type="text"
                  value={recordExpModal.receiptNo}
                  onChange={(e) =>
                    setRecordExpModal((p) => p && { ...p, receiptNo: e.target.value })
                  }
                  placeholder="e.g. INV-9482"
                  className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl font-mono-num"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">Claim Status</label>
                  <span className="text-[10px] text-slate-400">(Auto)</span>
                </div>
                <div className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-cyan-700 font-semibold flex items-center justify-between">
                  <span>
                    {recordExpModal.entryType === 'company_paid'
                      ? 'Approved (Direct)'
                      : 'Pending Payout'}
                  </span>
                </div>
              </div>
            </div>

            {/* Auto-create Accounting Bill Strip */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold text-slate-900">
                  Auto-create linked Bill in Accounting
                </div>
                <div className="text-[11px] text-emerald-700">
                  Automatically creates an official expense bill in Accounting &amp; Cash/Bank.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setRecordExpModal(
                    (p) => p && { ...p, postToAccounting: !p.postToAccounting }
                  )
                }
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                  recordExpModal.postToAccounting
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white border border-slate-300 text-slate-700'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>Sync to Accounting</span>
              </button>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Remarks / Notes (Optional)
              </label>
              <textarea
                rows={2}
                value={recordExpModal.notes}
                onChange={(e) =>
                  setRecordExpModal((p) => p && { ...p, notes: e.target.value })
                }
                placeholder="Additional details, typing center info, vendor name, or specific claim purpose..."
                className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-[11px] text-slate-400">* Required fields</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRecordExpModal(null)}
                  className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold cursor-pointer"
                >
                  {recordExpModal.editId ? 'Update Expense' : 'Save Expense'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MAP EXISTING ACCOUNTING BILL MODAL (Screenshot 5) ==================== */}
      {mapBillModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setMapBillModalOpen(false)}
        >
          <form
            onSubmit={handleMapExistingBill}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-indigo-600" />
                  <span>Map Existing Accounting Bill to Employee</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Link an existing bill from Accounting to an employee with zero duplicate journal
                  entries.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMapBillModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Step 1: Select Bill Box */}
            <div className="border border-slate-200 rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-800">
                  1. Select Bill from Accounting ({mappableAccountingBills.length} unmapped
                  available) *
                </span>
                <input
                  type="text"
                  value={mapBillSearch}
                  onChange={(e) => setMapBillSearch(e.target.value)}
                  placeholder="Search bills..."
                  className="px-3 py-1.5 text-xs text-slate-900 border border-slate-200 rounded-lg min-w-[180px]"
                />
              </div>

              {filteredMappableBills.length === 0 ? (
                <div className="py-6 text-center text-slate-400">
                  No unmapped Expense or Purchase Bills found in Accounting.
                </div>
              ) : (
                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {filteredMappableBills.map((bill) => {
                    const selected = mapBillForm.sourceKey === bill.key;
                    return (
                      <div
                        key={bill.key}
                        onClick={() =>
                          setMapBillForm((p) => ({
                            ...p,
                            sourceKey: bill.key,
                            amount: bill.amount,
                            title: bill.label.slice(0, 80),
                          }))
                        }
                        className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                          selected
                            ? 'border-indigo-500 bg-indigo-50/50'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-slate-900 font-mono-num">
                            {bill.refNo}
                          </span>
                          <span className="text-slate-400 font-mono-num">({bill.date})</span>
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold truncate">
                            {bill.category}
                          </span>
                          <span className="text-slate-600 truncate">{bill.label}</span>
                        </div>
                        <span className="font-bold font-mono-num text-slate-900 shrink-0">
                          {formatCurrency(biz.currency, bill.amount)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Step 2: Assign to Employee & Purpose */}
            <div className="space-y-3">
              <div className="font-bold text-slate-800">2. Assign to Employee &amp; Purpose</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Employee *</label>
                  <select
                    required
                    value={mapBillForm.employeeId}
                    onChange={(e) =>
                      setMapBillForm((p) => ({ ...p, employeeId: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="">Search or select employee...</option>
                    {employees.map((em) => (
                      <option key={em.id} value={em.id}>
                        {em.name} ({em.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Expense Category *
                  </label>
                  <select
                    value={mapBillForm.category}
                    onChange={(e) =>
                      setMapBillForm((p) => ({ ...p, category: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white"
                  >
                    {allExpenseCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">
                      Expense Title / Description *
                    </label>
                    <span className="text-[11px] text-slate-400">
                      {mapBillForm.title.length}/80
                    </span>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={mapBillForm.title}
                    onChange={(e) =>
                      setMapBillForm((p) => ({ ...p, title: e.target.value }))
                    }
                    placeholder="e.g. Visa Renewal Fee for Employee"
                    className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Amount ({biz.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={mapBillForm.amount || ''}
                    onChange={(e) =>
                      setMapBillForm((p) => ({ ...p, amount: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-slate-50 font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nature</label>
                  <select
                    value={mapBillForm.entryType}
                    onChange={(e) =>
                      setMapBillForm((p) => ({
                        ...p,
                        entryType: e.target.value as 'company_paid' | 'staff_claim',
                      }))
                    }
                    className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="company_paid">Company-Paid (Direct)</option>
                    <option value="staff_claim">Reimbursable (Staff Claim)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={mapBillForm.status}
                    onChange={(e) =>
                      setMapBillForm((p) => ({
                        ...p,
                        status: e.target.value as 'Pending' | 'Settled',
                      }))
                    }
                    className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="Settled">Approved</option>
                    <option value="Pending">Pending Payout</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Remarks / Notes</label>
                <textarea
                  rows={2}
                  value={mapBillForm.notes}
                  onChange={(e) =>
                    setMapBillForm((p) => ({ ...p, notes: e.target.value }))
                  }
                  placeholder="Add any internal HR remarks or reference..."
                  className="w-full px-3 py-2 text-slate-900 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setMapBillModalOpen(false)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!mapBillForm.sourceKey || !mapBillForm.employeeId}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl font-semibold cursor-pointer"
              >
                Map Bill to Employee
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Employee Confirmation */}
      {deleteEmpConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setDeleteEmpConfirm(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">Delete Employee?</h3>
            <p className="text-slate-600">
              Are you sure you want to remove <strong>{deleteEmpConfirm.name}</strong>?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteEmpConfirm(null)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateBiz((b) => ({
                    ...b,
                    employees: (b.employees || []).filter(
                      (x) => x.id !== deleteEmpConfirm.id
                    ),
                  }));
                  setDeleteEmpConfirm(null);
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Claim Confirmation */}
      {deleteClaimConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setDeleteClaimConfirm(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">Delete Expense Entry?</h3>
            <p className="text-slate-600">
              Are you sure you want to delete &ldquo;{deleteClaimConfirm.description}&rdquo; (
              {formatCurrency(biz.currency, deleteClaimConfirm.amount)})?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteClaimConfirm(null)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateBiz((b) => ({
                    ...b,
                    hrExpenseClaims: (b.hrExpenseClaims || []).filter(
                      (x) => x.id !== deleteClaimConfirm.id
                    ),
                    expenses: deleteClaimConfirm.accountingExpenseId
                      ? (b.expenses || []).filter(
                          (ex) => ex.id !== deleteClaimConfirm.accountingExpenseId
                        )
                      : b.expenses,
                  }));
                  setDeleteClaimConfirm(null);
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
