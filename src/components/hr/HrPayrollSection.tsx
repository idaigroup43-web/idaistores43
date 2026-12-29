import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BarChart2,
  Calendar,
  CheckCircle2,
  DollarSign,
  ExternalLink,
  FileSpreadsheet,
  Lock,
  Plus,
  Printer,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  BusinessProfile,
  EmployeeRecord,
  HrExpenseClaimRecord,
  HrMasterConfig,
  PayrollRunLine,
  PayrollRunRecord,
} from '../../types';
import { formatCurrency, todayStr, uid } from '../../data/store';
import {
  computeEmployeeProRataWorkingDays,
  computeMonthlyWorkingDaysAndHours,
  formatMonthYearLabel,
  HR_MONTHS,
} from './hrUtils';

interface HrPayrollSectionProps {
  biz: BusinessProfile;
  employees: EmployeeRecord[];
  claims: HrExpenseClaimRecord[];
  masters: HrMasterConfig;
  dailyWorkingHours: number;
  weeklyOffDays: string[];
  autoPostPayrollExpense: boolean;
  includeClaimsInPayroll: boolean;
  onBack: () => void;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

export const HrPayrollSection: React.FC<HrPayrollSectionProps> = ({
  biz,
  employees,
  claims,
  masters,
  dailyWorkingHours,
  weeklyOffDays,
  autoPostPayrollExpense,
  includeClaimsInPayroll,
  onBack,
  onUpdateBiz,
}) => {
  const nowDate = new Date();
  const [viewMode, setViewMode] = useState<'payroll' | 'pnl'>('payroll');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(
    biz.payrollRuns?.[0]?.id || null
  );

  // Payroll Runs List Filters
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [filterYear, setFilterYear] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'Draft' | 'Paid'>('all');

  // Generate Payroll Modal
  const [genModalOpen, setGenModalOpen] = useState(false);
  const [genMonth, setGenMonth] = useState<number>(nowDate.getMonth() + 1);
  const [genYear, setGenYear] = useState<number>(nowDate.getFullYear());

  // Lock & Delete Modals
  const [lockModalRun, setLockModalRun] = useState<PayrollRunRecord | null>(null);
  const [lockPayAccount, setLockPayAccount] = useState<string>(
    biz.banks?.[0]?.name || 'Cash Counter'
  );
  const [deleteModalRun, setDeleteModalRun] = useState<PayrollRunRecord | null>(null);
  const [payslipPreview, setPayslipPreview] = useState<{
    run: PayrollRunRecord;
    line?: PayrollRunLine;
  } | null>(null);

  // Profit & Loss Sub-view state
  const [pnlMonth, setPnlMonth] = useState<number>(nowDate.getMonth() + 1);
  const [pnlYear, setPnlYear] = useState<number>(nowDate.getFullYear());
  const [pnlGeneratedPeriod, setPnlGeneratedPeriod] = useState<{
    month: number;
    year: number;
  } | null>(null);

  const payrollRuns = biz.payrollRuns || [];

  const availableYears = useMemo(() => {
    const yrs = new Set<number>([nowDate.getFullYear() - 1, nowDate.getFullYear(), nowDate.getFullYear() + 1]);
    for (const r of payrollRuns) {
      const y = Number(r.month.split('-')[0]);
      if (y) yrs.add(y);
    }
    return Array.from(yrs).sort((a, b) => b - a);
  }, [payrollRuns, nowDate]);

  const filteredRuns = useMemo(() => {
    return payrollRuns.filter((r) => {
      const [yStr, mStr] = r.month.split('-');
      if (filterMonth !== 'all' && Number(mStr) !== Number(filterMonth)) return false;
      if (filterYear !== 'all' && Number(yStr) !== Number(filterYear)) return false;
      if (filterStatus !== 'all' && r.status !== filterStatus) return false;
      return true;
    });
  }, [payrollRuns, filterMonth, filterYear, filterStatus]);

  const selectedRun = useMemo(
    () => payrollRuns.find((r) => r.id === selectedRunId) || null,
    [payrollRuns, selectedRunId]
  );

  const genSchedulePreview = useMemo(
    () => computeMonthlyWorkingDaysAndHours(genYear, genMonth, weeklyOffDays, dailyWorkingHours),
    [genYear, genMonth, weeklyOffDays, dailyWorkingHours]
  );

  const handleGeneratePayroll = (e: React.FormEvent) => {
    e.preventDefault();
    const ym = `${genYear}-${String(genMonth).padStart(2, '0')}`;
    const { workingDays, scheduledHours } = computeMonthlyWorkingDaysAndHours(
      genYear,
      genMonth,
      weeklyOffDays,
      dailyWorkingHours
    );

    const activeEmps = employees.filter((emp) => (emp.status || 'Active') === 'Active');
    const lines: PayrollRunLine[] = activeEmps.map((emp) => {
      const empDays = computeEmployeeProRataWorkingDays(
        genYear,
        genMonth,
        emp.joiningDate,
        weeklyOffDays
      );
      const workedHours = Math.min(scheduledHours, empDays * Math.max(1, dailyWorkingHours || 8));
      const baseSalary = Number(emp.salary) || 0;
      const proratedBase = Number(
        ((baseSalary * workedHours) / Math.max(1, scheduledHours)).toFixed(2)
      );

      let defaultAllowances = 0;
      let defaultDeductions = 0;
      for (const comp of masters.salaryComponents) {
        const val =
          comp.calcType === 'percent'
            ? (proratedBase * (comp.defaultValue || 0)) / 100
            : comp.defaultValue || 0;
        if (comp.kind === 'allowance') defaultAllowances += val;
        else defaultDeductions += val;
      }

      const pendingEmpClaims = includeClaimsInPayroll
        ? claims.filter(
            (c) =>
              c.entryType === 'staff_claim' &&
              c.status === 'Pending' &&
              c.employeeId === emp.id
          )
        : [];
      const claimsSum = pendingEmpClaims.reduce((s, c) => s + c.amount, 0);

      const grossPay = Number(
        (proratedBase + defaultAllowances + claimsSum).toFixed(2)
      );
      const netPay = Math.max(
        0,
        Number((grossPay - defaultDeductions).toFixed(2))
      );

      return {
        employeeId: emp.id,
        employeeCode: emp.code || '',
        employeeName: emp.name,
        role: emp.role || '',
        department: emp.department || '',
        workingDays,
        presentDays: empDays,
        scheduledHours,
        workedHours,
        proratedBase,
        baseSalary,
        allowances: Number(defaultAllowances.toFixed(2)),
        overtimeOrBonus: 0,
        claimsPayout: Number(claimsSum.toFixed(2)),
        deductions: Number(defaultDeductions.toFixed(2)),
        grossPay,
        netPay,
        settledClaimIds: pendingEmpClaims.map((c) => c.id),
      };
    });

    const totalGross = Number(
      lines
        .reduce((s, l) => s + (l.grossPay ?? l.proratedBase ?? l.baseSalary), 0)
        .toFixed(2)
    );
    const totalDeductions = Number(
      lines.reduce((s, l) => s + l.deductions, 0).toFixed(2)
    );
    const totalClaims = Number(
      lines.reduce((s, l) => s + l.claimsPayout, 0).toFixed(2)
    );
    const totalNet = Number(lines.reduce((s, l) => s + l.netPay, 0).toFixed(2));

    const newRun: PayrollRunRecord = {
      id: uid(),
      month: ym,
      runDate: todayStr(),
      payMode: biz.banks?.[0]?.name || 'Cash Counter',
      status: 'Draft',
      totalGross,
      totalDeductions,
      totalClaims,
      totalNet,
      lines,
    };

    onUpdateBiz((b) => ({
      ...b,
      payrollRuns: [newRun, ...(b.payrollRuns || [])],
    }));
    setSelectedRunId(newRun.id);
    setGenModalOpen(false);
  };

  const handleEditDraftLine = (
    runId: string,
    empId: string,
    patch: Partial<{ workedHours: number; allowances: number; deductions: number }>
  ) => {
    onUpdateBiz((b) => ({
      ...b,
      payrollRuns: (b.payrollRuns || []).map((run) => {
        if (run.id !== runId || run.status === 'Paid') return run;
        const updatedLines = run.lines.map((line) => {
          if (line.employeeId !== empId) return line;
          const schedHrs =
            line.scheduledHours ||
            Math.max(1, line.workingDays * Math.max(1, dailyWorkingHours || 8));
          const workedHrs =
            patch.workedHours !== undefined
              ? Math.max(0, Math.min(schedHrs * 2, Number(patch.workedHours) || 0))
              : line.workedHours ?? schedHrs;
          const proratedBase = Number(
            (((Number(line.baseSalary) || 0) * workedHrs) / Math.max(1, schedHrs)).toFixed(2)
          );
          const allowances =
            patch.allowances !== undefined
              ? Math.max(0, Number(patch.allowances) || 0)
              : Number(line.allowances) || 0;
          const deductions =
            patch.deductions !== undefined
              ? Math.max(0, Number(patch.deductions) || 0)
              : Number(line.deductions) || 0;
          const grossPay = Number(
            (
              proratedBase +
              allowances +
              (Number(line.overtimeOrBonus) || 0) +
              (Number(line.claimsPayout) || 0)
            ).toFixed(2)
          );
          const netPay = Math.max(0, Number((grossPay - deductions).toFixed(2)));
          return {
            ...line,
            scheduledHours: schedHrs,
            workedHours: workedHrs,
            presentDays: Number((workedHrs / Math.max(1, dailyWorkingHours || 8)).toFixed(1)),
            proratedBase,
            allowances,
            deductions,
            grossPay,
            netPay,
          };
        });

        const totalGross = Number(
          updatedLines
            .reduce((s, l) => s + (l.grossPay ?? l.proratedBase ?? l.baseSalary), 0)
            .toFixed(2)
        );
        const totalDeductions = Number(
          updatedLines.reduce((s, l) => s + l.deductions, 0).toFixed(2)
        );
        const totalNet = Number(
          updatedLines.reduce((s, l) => s + l.netPay, 0).toFixed(2)
        );
        return {
          ...run,
          lines: updatedLines,
          totalGross,
          totalDeductions,
          totalNet,
        };
      }),
    }));
  };

  const handleConfirmLockPayroll = () => {
    if (!lockModalRun || lockModalRun.status === 'Paid') return;
    const run = lockModalRun;
    const lockDate = todayStr();
    const chosenAccount = lockPayAccount || run.payMode || 'Cash Counter';
    const accExpId = autoPostPayrollExpense ? uid() : undefined;
    const settledIds = new Set(run.lines.flatMap((l) => l.settledClaimIds || []));

    onUpdateBiz((b) => {
      let nextExpenses = b.expenses || [];
      let nextBanks = b.banks || [];
      let nextBankTxns = b.bankTransactions || [];
      let nextClaims = b.hrExpenseClaims || [];

      if (settledIds.size > 0) {
        nextClaims = nextClaims.map((c) =>
          settledIds.has(c.id)
            ? { ...c, status: 'Settled', settledOn: lockDate, payMode: `Payroll ${run.month}` }
            : c
        );
      }

      if (accExpId && run.totalNet > 0) {
        nextExpenses = [
          ...nextExpenses,
          {
            id: accExpId,
            expNo: `PAY-${run.month}`,
            date: lockDate,
            category: 'Staff Salary',
            amount: Number(run.totalNet.toFixed(2)),
            paidAmount: Number(run.totalNet.toFixed(2)),
            status: 'Paid',
            payMode: 'cash',
            paymentSplits: [
              { id: uid(), method: chosenAccount, amount: Number(run.totalNet.toFixed(2)) },
            ],
            note: `Monthly Payroll (${formatMonthYearLabel(run.month)}) · ${run.lines.length} Staff`,
          },
        ];

        const bank = nextBanks.find((bk) => bk.name === chosenAccount);
        if (bank) {
          nextBanks = nextBanks.map((bk) =>
            bk.id === bank.id
              ? { ...bk, balance: Number((bk.balance - run.totalNet).toFixed(2)) }
              : bk
          );
          nextBankTxns = [
            ...nextBankTxns,
            {
              id: uid(),
              bankId: bank.id,
              date: lockDate,
              type: 'Adjust Bank Balance',
              details: `Payroll Run (${formatMonthYearLabel(run.month)})`,
              counterparty: `Payroll ${run.month}`,
              amount: -Number(run.totalNet.toFixed(2)),
            },
          ];
        }
      }

      return {
        ...b,
        payrollRuns: (b.payrollRuns || []).map((r) =>
          r.id === run.id
            ? {
                ...r,
                status: 'Paid',
                lockedAt: lockDate,
                payMode: chosenAccount,
                accountingExpenseId: accExpId,
              }
            : r
        ),
        hrExpenseClaims: nextClaims,
        expenses: nextExpenses,
        banks: nextBanks,
        bankTransactions: nextBankTxns,
      };
    });

    setLockModalRun(null);
  };

  const handleConfirmDeletePayroll = () => {
    if (!deleteModalRun) return;
    const target = deleteModalRun;

    onUpdateBiz((b) => {
      let nextExpenses = b.expenses || [];
      let nextBanks = b.banks || [];
      let nextBankTxns = b.bankTransactions || [];

      if (target.accountingExpenseId) {
        const linkedExp = nextExpenses.find((ex) => ex.id === target.accountingExpenseId);
        nextExpenses = nextExpenses.filter((ex) => ex.id !== target.accountingExpenseId);
        if (linkedExp) {
          const splitMethod = linkedExp.paymentSplits?.[0]?.method || target.payMode;
          const bank = nextBanks.find((bk) => bk.name === splitMethod);
          if (bank) {
            nextBanks = nextBanks.map((bk) =>
              bk.id === bank.id
                ? { ...bk, balance: Number((bk.balance + linkedExp.amount).toFixed(2)) }
                : bk
            );
            nextBankTxns = nextBankTxns.filter(
              (tx) =>
                !(
                  tx.bankId === bank.id &&
                  tx.counterparty === `Payroll ${target.month}` &&
                  Math.abs(Math.abs(tx.amount) - linkedExp.amount) < 0.01
                )
            );
          }
        }
      }

      const remainingRuns = (b.payrollRuns || []).filter((r) => r.id !== target.id);
      if (selectedRunId === target.id) {
        setSelectedRunId(remainingRuns[0]?.id || null);
      }

      return {
        ...b,
        payrollRuns: remainingRuns,
        expenses: nextExpenses,
        banks: nextBanks,
        bankTransactions: nextBankTxns,
      };
    });

    setDeleteModalRun(null);
  };

  /* -------------------- PROFIT & LOSS REPORT COMPUTATION -------------------- */
  const pnlReport = useMemo(() => {
    if (!pnlGeneratedPeriod) return null;
    const ym = `${pnlGeneratedPeriod.year}-${String(pnlGeneratedPeriod.month).padStart(2, '0')}`;

    const monthSales = (biz.invoices || []).filter(
      (i) => i.type === 'sale' && i.status !== 'Cancelled' && i.date.startsWith(ym)
    );
    const totalSalesIncome = monthSales.reduce((s, i) => s + (i.grandTotal || 0), 0);

    const monthSaleReturns = (biz.salesDocs || []).filter(
      (d) => d.docType === 'sale_return' && d.status !== 'Cancelled' && d.date.startsWith(ym)
    );
    const totalSaleReturns = monthSaleReturns.reduce((s, d) => s + (d.grandTotal || 0), 0);

    const monthPurchases = (biz.invoices || []).filter(
      (i) => i.type === 'purchase' && i.status !== 'Cancelled' && i.date.startsWith(ym)
    );
    const totalPurchases = monthPurchases.reduce((s, i) => s + (i.grandTotal || 0), 0);

    const monthPayrollRuns = payrollRuns.filter((r) => r.month === ym);
    const payrollCost = monthPayrollRuns.reduce((s, r) => s + (r.totalNet || 0), 0);
    const lockedPayrollAccIds = new Set(
      monthPayrollRuns.map((r) => r.accountingExpenseId).filter(Boolean)
    );

    const monthHrClaims = claims.filter((c) => c.date.startsWith(ym));
    const hrClaimDirectIds = new Set(
      monthHrClaims.map((c) => c.accountingExpenseId || c.mappedTxnId).filter(Boolean)
    );
    const hrDirectCost = monthHrClaims.reduce((s, c) => s + (c.amount || 0), 0);

    const otherAccountingExpenses = (biz.expenses || []).filter(
      (ex) =>
        ex.date.startsWith(ym) &&
        !lockedPayrollAccIds.has(ex.id) &&
        !hrClaimDirectIds.has(ex.id)
    );
    const otherExpTotal = otherAccountingExpenses.reduce((s, e) => s + (e.amount || 0), 0);

    const netIncome = totalSalesIncome - totalSaleReturns;
    const totalExpenses = totalPurchases + payrollCost + hrDirectCost + otherExpTotal;
    const netProfit = netIncome - totalExpenses;

    return {
      ym,
      label: formatMonthYearLabel(ym),
      salesCount: monthSales.length,
      totalSalesIncome,
      totalSaleReturns,
      netIncome,
      purchasesCount: monthPurchases.length,
      totalPurchases,
      payrollRunsCount: monthPayrollRuns.length,
      payrollCost,
      hrClaimsCount: monthHrClaims.length,
      hrDirectCost,
      otherExpCount: otherAccountingExpenses.length,
      otherExpTotal,
      totalExpenses,
      netProfit,
    };
  }, [pnlGeneratedPeriod, biz.invoices, biz.salesDocs, biz.expenses, payrollRuns, claims]);

  if (viewMode === 'pnl') {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setViewMode('payroll')}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200/70 cursor-pointer"
            title="Back to Payroll Processing"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Profit &amp; Loss Report</h2>
            <p className="text-xs text-slate-500">Monthly income vs expense analysis</p>
          </div>
        </div>

        {/* Select Period Card matching screenshot */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4 max-w-3xl">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Select Period</h3>
            <p className="text-xs text-slate-500">Choose month and year to generate report</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Month</label>
              <select
                value={pnlMonth}
                onChange={(e) => setPnlMonth(Number(e.target.value))}
                className="px-3.5 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-xl min-w-[140px]"
              >
                {HR_MONTHS.map((mName, idx) => (
                  <option key={mName} value={idx + 1}>
                    {mName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Year</label>
              <select
                value={pnlYear}
                onChange={(e) => setPnlYear(Number(e.target.value))}
                className="px-3.5 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-xl min-w-[100px] font-mono-num"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => setPnlGeneratedPeriod({ month: pnlMonth, year: pnlYear })}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl cursor-pointer shadow-xs"
            >
              Generate Report
            </button>
          </div>
        </div>

        {pnlReport && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-bold text-slate-500 uppercase">
                  Net Sales Income
                </div>
                <div className="text-lg font-bold font-mono-num text-emerald-700 mt-1">
                  {formatCurrency(biz.currency, pnlReport.netIncome)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {pnlReport.salesCount} sale invoices
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-bold text-slate-500 uppercase">
                  Monthly Payroll Cost
                </div>
                <div className="text-lg font-bold font-mono-num text-indigo-700 mt-1">
                  {formatCurrency(biz.currency, pnlReport.payrollCost)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {pnlReport.payrollRunsCount} payroll run(s)
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="text-[11px] font-bold text-slate-500 uppercase">
                  Total Costs &amp; Expenses
                </div>
                <div className="text-lg font-bold font-mono-num text-red-600 mt-1">
                  {formatCurrency(biz.currency, pnlReport.totalExpenses)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Purchases + HR + Operating
                </div>
              </div>
              <div
                className={`border rounded-xl p-4 ${
                  pnlReport.netProfit >= 0
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-red-50 border-red-200'
                }`}
              >
                <div className="text-[11px] font-bold text-slate-600 uppercase">
                  {pnlReport.netProfit >= 0 ? 'Net Profit' : 'Net Loss'} ({pnlReport.label})
                </div>
                <div
                  className={`text-lg font-bold font-mono-num mt-1 ${
                    pnlReport.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {formatCurrency(biz.currency, pnlReport.netProfit)}
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5">Income minus all costs</div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">
                  Income vs Expense Breakdown — {pnlReport.label}
                </span>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-5 text-left font-semibold">Category</th>
                    <th className="py-2.5 px-5 text-left font-semibold">Entries</th>
                    <th className="py-2.5 px-5 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-2.5 px-5 font-semibold text-emerald-700">
                      Gross Sales Revenue (+)
                    </td>
                    <td className="py-2.5 px-5 text-slate-600">{pnlReport.salesCount}</td>
                    <td className="py-2.5 px-5 text-right font-mono-num font-bold text-emerald-700">
                      {formatCurrency(biz.currency, pnlReport.totalSalesIncome)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-5 font-semibold text-slate-700">
                      Less: Sale Returns (-)
                    </td>
                    <td className="py-2.5 px-5 text-slate-600">—</td>
                    <td className="py-2.5 px-5 text-right font-mono-num text-red-600">
                      -{formatCurrency(biz.currency, pnlReport.totalSaleReturns)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-5 font-semibold text-slate-700">
                      Purchases &amp; Stock Cost (-)
                    </td>
                    <td className="py-2.5 px-5 text-slate-600">{pnlReport.purchasesCount}</td>
                    <td className="py-2.5 px-5 text-right font-mono-num text-red-600">
                      -{formatCurrency(biz.currency, pnlReport.totalPurchases)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-5 font-semibold text-slate-700">
                      Monthly Staff Payroll (-)
                    </td>
                    <td className="py-2.5 px-5 text-slate-600">{pnlReport.payrollRunsCount}</td>
                    <td className="py-2.5 px-5 text-right font-mono-num text-red-600">
                      -{formatCurrency(biz.currency, pnlReport.payrollCost)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-5 font-semibold text-slate-700">
                      HR Employee Expenses &amp; Claims (-)
                    </td>
                    <td className="py-2.5 px-5 text-slate-600">{pnlReport.hrClaimsCount}</td>
                    <td className="py-2.5 px-5 text-right font-mono-num text-red-600">
                      -{formatCurrency(biz.currency, pnlReport.hrDirectCost)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-5 font-semibold text-slate-700">
                      Other General Operating Expenses (-)
                    </td>
                    <td className="py-2.5 px-5 text-slate-600">{pnlReport.otherExpCount}</td>
                    <td className="py-2.5 px-5 text-right font-mono-num text-red-600">
                      -{formatCurrency(biz.currency, pnlReport.otherExpTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header matching screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="mt-1 p-1.5 rounded-lg text-slate-600 hover:bg-slate-200/70 cursor-pointer"
            title="Back to HR Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Payroll Processing</h2>
            <p className="text-xs text-slate-500">Generate and manage monthly payroll</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('pnl')}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <BarChart2 className="w-3.5 h-3.5 text-slate-600" />
            <span>Profit &amp; Loss</span>
          </button>
          <button
            type="button"
            onClick={() => setGenModalOpen(true)}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Generate Payroll</span>
          </button>
        </div>
      </div>

      {/* Split Layout matching screenshot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Payroll Runs List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-700" />
              <span>Payroll Runs</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">Select a run to view details</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg cursor-pointer"
            >
              <option value="all">All Months</option>
              {HR_MONTHS.map((mName, idx) => (
                <option key={mName} value={idx + 1}>
                  {mName}
                </option>
              ))}
            </select>

            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              className="px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg cursor-pointer font-mono-num"
            >
              <option value="all">All Years</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'all' | 'Draft' | 'Paid')}
              className="px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg cursor-pointer"
            >
              <option value="all">All Status</option>
              <option value="Draft">Draft</option>
              <option value="Paid">Locked</option>
            </select>
          </div>

          {filteredRuns.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No payroll runs found. Click &ldquo;+ Generate Payroll&rdquo; to create one.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredRuns.map((run) => {
                const isSelected = selectedRun?.id === run.id;
                const isLocked = run.status === 'Paid';
                return (
                  <div
                    key={run.id}
                    onClick={() => setSelectedRunId(run.id)}
                    className={`rounded-xl border p-3.5 cursor-pointer transition-all ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/40 shadow-xs'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {formatMonthYearLabel(run.month)}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {run.lines.length} employees
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                          isLocked
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {isLocked ? 'Locked' : 'Draft'}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="text-slate-500">Net Pay: </span>
                        <span className="font-bold font-mono-num text-emerald-600">
                          {formatCurrency(biz.currency, run.totalNet)}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                        <ExternalLink className="w-3 h-3" />
                        <span>Review</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Payroll Details */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs min-h-[300px]">
          {!selectedRun ? (
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-700" />
                <span>Payroll Details</span>
              </h3>
              <p className="text-[11px] text-slate-500">Select a payroll run to view details</p>
              <div className="py-16 flex flex-col items-center justify-center text-slate-400 gap-2">
                <DollarSign className="w-8 h-8 opacity-40" />
                <span className="text-xs">Select a payroll run from the list</span>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Detail Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Users className="w-4 h-4 text-slate-700" />
                    <span>{formatMonthYearLabel(selectedRun.month)} Payroll</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Employee payroll breakdown
                    {selectedRun.status === 'Paid' && selectedRun.lockedAt
                      ? ` · Locked on ${selectedRun.lockedAt} (${selectedRun.payMode})`
                      : ' · Draft (Editable)'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPayslipPreview({ run: selectedRun })}
                    className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteModalRun(selectedRun)}
                    className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                  {selectedRun.status === 'Paid' ? (
                    <span className="px-3.5 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold rounded-lg flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5" />
                      <span>Locked</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setLockPayAccount(
                          selectedRun.payMode || biz.banks?.[0]?.name || 'Cash Counter'
                        );
                        setLockModalRun(selectedRun);
                      }}
                      className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Lock Payroll</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 3 KPI Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-3.5">
                  <div className="text-[11px] font-semibold text-blue-600">Total Employees</div>
                  <div className="text-xl font-bold font-mono-num text-blue-700 mt-1">
                    {selectedRun.lines.length}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 p-3.5">
                  <div className="text-[11px] font-semibold text-emerald-700">
                    Total Gross Pay
                  </div>
                  <div className="text-xl font-bold font-mono-num text-emerald-700 mt-1">
                    {formatCurrency(biz.currency, selectedRun.totalGross)}
                  </div>
                </div>
                <div className="rounded-xl bg-purple-50/70 border border-purple-100 p-3.5">
                  <div className="text-[11px] font-semibold text-purple-700">Total Net Pay</div>
                  <div className="text-xl font-bold font-mono-num text-purple-700 mt-1">
                    {formatCurrency(biz.currency, selectedRun.totalNet)}
                  </div>
                </div>
              </div>

              {/* Breakdown Table */}
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-3 text-left font-semibold">Employee</th>
                      <th className="py-2.5 px-3 text-center font-semibold">Hours</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Base</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Allowances</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Deductions</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Gross</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Net Pay</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedRun.lines.map((line) => {
                      const schedHrs =
                        line.scheduledHours ||
                        Math.max(1, line.workingDays * Math.max(1, dailyWorkingHours || 8));
                      const workedHrs =
                        line.workedHours ??
                        Math.round(line.presentDays * Math.max(1, dailyWorkingHours || 8));
                      const proratedBase =
                        line.proratedBase ??
                        Number(
                          ((line.baseSalary * workedHrs) / Math.max(1, schedHrs)).toFixed(2)
                        );
                      const grossVal =
                        line.grossPay ??
                        Number(
                          (
                            proratedBase +
                            line.allowances +
                            (line.overtimeOrBonus || 0) +
                            (line.claimsPayout || 0)
                          ).toFixed(2)
                        );
                      const isDraft = selectedRun.status !== 'Paid';

                      return (
                        <tr key={line.employeeId} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{line.employeeName}</div>
                            <div className="text-[11px] text-slate-500 font-mono-num">
                              {line.employeeCode}
                              {line.claimsPayout > 0 && (
                                <span className="ml-1.5 text-purple-600">
                                  · +{line.claimsPayout.toFixed(2)} Claims
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono-num text-slate-700">
                            {isDraft ? (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  step={1}
                                  value={workedHrs}
                                  onChange={(e) =>
                                    handleEditDraftLine(selectedRun.id, line.employeeId, {
                                      workedHours: Number(e.target.value),
                                    })
                                  }
                                  className="w-14 px-1.5 py-0.5 text-center border border-slate-200 rounded font-mono-num text-slate-900"
                                />
                                <span className="text-slate-400">/{schedHrs}</span>
                              </div>
                            ) : (
                              <span>
                                {workedHrs}/{schedHrs}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-slate-800">
                            {proratedBase.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-emerald-600">
                            {isDraft ? (
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={line.allowances}
                                onChange={(e) =>
                                  handleEditDraftLine(selectedRun.id, line.employeeId, {
                                    allowances: Number(e.target.value),
                                  })
                                }
                                className="w-20 px-1.5 py-0.5 text-right border border-slate-200 rounded font-mono-num text-emerald-700"
                              />
                            ) : (
                              <span>
                                +
                                {line.allowances.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-red-600">
                            {isDraft ? (
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={line.deductions}
                                onChange={(e) =>
                                  handleEditDraftLine(selectedRun.id, line.employeeId, {
                                    deductions: Number(e.target.value),
                                  })
                                }
                                className="w-20 px-1.5 py-0.5 text-right border border-slate-200 rounded font-mono-num text-red-600"
                              />
                            ) : (
                              <span>
                                -
                                {line.deductions.toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                            {grossVal.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-bold text-indigo-600">
                            {line.netPay.toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Generate Payroll Modal matching screenshot */}
      {genModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setGenModalOpen(false)}
        >
          <form
            onSubmit={handleGeneratePayroll}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Generate Payroll</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Select the month and year to generate payroll for all active employees.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGenModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-800 mb-1.5">Month</label>
                <select
                  value={genMonth}
                  onChange={(e) => setGenMonth(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs text-slate-900 border border-slate-300 rounded-lg bg-white"
                >
                  {HR_MONTHS.map((mName, idx) => (
                    <option key={mName} value={idx + 1}>
                      {mName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-800 mb-1.5">Year</label>
                <select
                  value={genYear}
                  onChange={(e) => setGenYear(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs text-slate-900 border border-slate-300 rounded-lg bg-white font-mono-num"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 space-y-1">
              <div>
                Schedule: <strong>{genSchedulePreview.workingDays} working days</strong> (
                <strong>{genSchedulePreview.scheduledHours} hours</strong> at{' '}
                {dailyWorkingHours || 8} hrs/day)
              </div>
              <div>
                Weekly Off: {weeklyOffDays.length > 0 ? weeklyOffDays.join(', ') : 'None'} · Active
                Employees:{' '}
                <strong>
                  {employees.filter((e) => (e.status || 'Active') === 'Active').length}
                </strong>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setGenModalOpen(false)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold cursor-pointer"
              >
                Generate
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Lock Payroll Modal matching screenshot */}
      {lockModalRun && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setLockModalRun(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between">
              <h3 className="text-base font-bold text-slate-900">Lock Payroll</h3>
              <button
                type="button"
                onClick={() => setLockModalRun(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-slate-600 leading-relaxed">
              This action is <strong className="text-slate-900">irreversible</strong>. Once
              locked, payroll cannot be changed. An expense document will be created automatically.
            </p>

            <div className="space-y-1.5 text-slate-700">
              <div>
                Locking will finalize the payroll for{' '}
                <strong>{formatMonthYearLabel(lockModalRun.month)}</strong>:
              </div>
              <ul className="list-disc pl-5 space-y-1">
                <li>{lockModalRun.lines.length} employees</li>
                <li>
                  Total Net Pay:{' '}
                  <strong>{formatCurrency(biz.currency, lockModalRun.totalNet)}</strong>
                </li>
              </ul>
            </div>

            {autoPostPayrollExpense && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Pay From Account
                </label>
                <select
                  value={lockPayAccount}
                  onChange={(e) => setLockPayAccount(e.target.value)}
                  className="w-full px-3 py-2 text-xs text-slate-900 border border-slate-200 rounded-lg bg-white"
                >
                  {(biz.banks || []).length === 0 && (
                    <option value="Cash Counter">Cash Counter</option>
                  )}
                  {(biz.banks || []).map((bk) => (
                    <option key={bk.id} value={bk.name}>
                      {bk.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLockModalRun(null)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmLockPayroll}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock Payroll</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Payroll Modal matching screenshot */}
      {deleteModalRun && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setDeleteModalRun(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 text-xs"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete Payroll</h3>
                <p className="text-slate-600 mt-1">
                  Are you sure you want to delete this payroll run?
                </p>
                <p className="text-slate-700 mt-2">
                  Are you sure you want to delete &ldquo;
                  <strong>{formatMonthYearLabel(deleteModalRun.month)}</strong>&rdquo;?
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteModalRun(null)}
                className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeletePayroll}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Payroll Sheet Modal */}
      {payslipPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setPayslipPreview(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Payroll Sheet — {formatMonthYearLabel(payslipPreview.run.month)} (
                {payslipPreview.run.status === 'Paid' ? 'Locked' : 'Draft'})
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPayslipPreview(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 overflow-y-auto text-xs space-y-3">
              <div className="flex justify-between text-slate-600">
                <span>
                  Firm: <strong>{biz.name}</strong>
                </span>
                <span>
                  Run Date: <strong className="font-mono-num">{payslipPreview.run.runDate}</strong>
                </span>
              </div>
              <table className="w-full border border-slate-200">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-3 text-left">Employee</th>
                    <th className="py-2 px-3 text-center">Hours</th>
                    <th className="py-2 px-3 text-right">Base</th>
                    <th className="py-2 px-3 text-right">Allowances</th>
                    <th className="py-2 px-3 text-right">Claims</th>
                    <th className="py-2 px-3 text-right">Deductions</th>
                    <th className="py-2 px-3 text-right">Net Pay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payslipPreview.run.lines.map((l) => {
                    const schedHrs =
                      l.scheduledHours || l.workingDays * Math.max(1, dailyWorkingHours || 8);
                    const workedHrs =
                      l.workedHours ??
                      Math.round(l.presentDays * Math.max(1, dailyWorkingHours || 8));
                    const baseVal = l.proratedBase ?? l.baseSalary;
                    return (
                      <tr key={l.employeeId}>
                        <td className="py-2 px-3 font-semibold text-slate-900">
                          {l.employeeName}{' '}
                          <span className="text-[11px] font-normal text-slate-500">
                            ({l.employeeCode})
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center font-mono-num">
                          {workedHrs}/{schedHrs}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {formatCurrency(biz.currency, baseVal)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num text-emerald-700">
                          +{formatCurrency(biz.currency, l.allowances + (l.overtimeOrBonus || 0))}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {formatCurrency(biz.currency, l.claimsPayout)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num text-red-600">
                          -{formatCurrency(biz.currency, l.deductions)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num font-bold text-indigo-700">
                          {formatCurrency(biz.currency, l.netPay)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="text-right text-sm font-bold text-slate-900">
                Total Net Payroll: {formatCurrency(biz.currency, payslipPreview.run.totalNet)}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
