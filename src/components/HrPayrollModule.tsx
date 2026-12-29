import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  FileText,
  Settings,
  ShieldAlert,
  Users,
  Wallet,
} from 'lucide-react';
import {
  BusinessProfile,
  EmployeeDocument,
  EmployeeRecord,
  HrMasterConfig,
} from '../types';
import { formatCurrency, offsetDaysStr, todayStr } from '../data/store';
import { getBizAppSettings } from './SettingsModule';
import { DEFAULT_HR_MASTERS, getBizHrMasters } from './hr/hrUtils';
import {
  HrCustomFieldsSection,
  HrMastersSection,
  HrSettingsModal,
} from './hr/HrMastersAndFieldsSection';
import { HrEmployeesSection } from './hr/HrEmployeesSection';
import { HrAssetsSection } from './hr/HrAssetsSection';
import { HrPayrollSection } from './hr/HrPayrollSection';

export { DEFAULT_HR_MASTERS, getBizHrMasters };

export type HrPageSection =
  | 'hr'
  | 'hr_employees'
  | 'hr_masters'
  | 'hr_custom_fields'
  | 'hr_assets'
  | 'hr_payroll';

interface HrPayrollModuleProps {
  biz: BusinessProfile;
  section: HrPageSection;
  initialEmployeesTab?: 'employees' | 'expenses';
  onClearInitialEmployeesTab?: () => void;
  onNavigate: (sec: HrPageSection) => void;
  onOpenEmployeesExpenses: () => void;
  onOpenHrSettings: () => void;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
}

export const HrPayrollModule: React.FC<HrPayrollModuleProps> = ({
  biz,
  section,
  initialEmployeesTab,
  onClearInitialEmployeesTab,
  onNavigate,
  onOpenEmployeesExpenses,
  onOpenHrSettings,
  onUpdateBiz,
}) => {
  const settings = getBizAppSettings(biz);
  const masters = useMemo(() => getBizHrMasters(biz), [biz]);
  const expiryWindowDays = settings.general.hrExpiryAlertDays ?? 30;
  const dailyWorkingHours = settings.general.hrDailyWorkingHours ?? 8;
  const weeklyOffDays = settings.general.hrWeeklyOffDays ?? ['Fri'];
  const codePrefix = settings.general.hrEmpCodePrefix ?? 'EMP-';
  const autoPostPayrollExpense = settings.general.hrAutoPostPayrollExpense !== false;
  const autoPostCompanyExpense = settings.general.hrAutoPostCompanyExpense !== false;
  const includeClaimsInPayroll = settings.general.hrIncludeClaimsInPayroll !== false;

  const [hrSettingsModalOpen, setHrSettingsModalOpen] = useState(false);

  const employees = useMemo(() => {
    return (biz.employees || []).map((e, idx) => ({
      ...e,
      code: e.code || `${codePrefix}${String(idx + 1).padStart(3, '0')}`,
      status: (e.status || 'Active') as 'Active' | 'Inactive',
      joiningDate: e.joiningDate || todayStr(),
    }));
  }, [biz.employees, codePrefix]);

  const claims = biz.hrExpenseClaims || [];
  const customFields = biz.hrCustomFields || [];
  const assets = biz.employeeAssets || [];

  const [empSubTab, setEmpSubTab] = useState<'employees' | 'expenses'>(
    initialEmployeesTab || 'employees'
  );
  useEffect(() => {
    if (initialEmployeesTab) {
      setEmpSubTab(initialEmployeesTab);
      onClearInitialEmployeesTab?.();
    }
  }, [initialEmployeesTab, onClearInitialEmployeesTab]);

  // Compliance computations for Dashboard
  const todayIso = todayStr();
  const expiryLimitIso = offsetDaysStr(expiryWindowDays);

  const docCompliance = useMemo(() => {
    const expired: { emp: EmployeeRecord; doc: EmployeeDocument }[] = [];
    const expiringSoon: { emp: EmployeeRecord; doc: EmployeeDocument }[] = [];
    for (const emp of employees) {
      for (const doc of emp.documents || []) {
        if (!doc.expiryDate) continue;
        if (doc.expiryDate < todayIso) {
          expired.push({ emp, doc });
        } else if (doc.expiryDate <= expiryLimitIso) {
          expiringSoon.push({ emp, doc });
        }
      }
    }
    return { expired, expiringSoon };
  }, [employees, todayIso, expiryLimitIso]);

  const totalPendingClaimsAmt = claims
    .filter((c) => c.entryType === 'staff_claim' && c.status === 'Pending')
    .reduce((s, c) => s + c.amount, 0);
  const issuedAssetsCount = assets.filter((a) => a.status === 'Issued').length;
  const activePayrollEstimate = employees
    .filter((e) => (e.status || 'Active') === 'Active')
    .reduce((s, e) => s + (Number(e.salary) || 0), 0);

  const updateMasters = (patch: Partial<HrMasterConfig>) => {
    onUpdateBiz((b) => ({
      ...b,
      hrMasters: {
        ...getBizHrMasters(b),
        ...patch,
      },
    }));
  };

  const handleSaveHrAttendanceSettings = (dailyHours: number, offs: string[]) => {
    onUpdateBiz((b) => {
      const cur = getBizAppSettings(b);
      return {
        ...b,
        appSettings: {
          ...cur,
          general: {
            ...cur.general,
            hrDailyWorkingHours: dailyHours,
            hrWeeklyOffDays: offs,
          },
        },
      };
    });
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation strip for quick switching across HR pages */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap items-center gap-1 shadow-xs">
        {(
          [
            { id: 'hr', label: 'Dashboard' },
            { id: 'hr_employees', label: 'Employees' },
            { id: 'hr_masters', label: 'HR Masters' },
            { id: 'hr_custom_fields', label: 'Custom Fields' },
            ...(settings.general.employeeAssets
              ? [{ id: 'hr_assets' as HrPageSection, label: 'Employee Assets' }]
              : []),
            ...(settings.general.payrollManagement
              ? [{ id: 'hr_payroll' as HrPageSection, label: 'Payroll Run' }]
              : []),
          ] as { id: HrPageSection; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onNavigate(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              section === tab.id
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setHrSettingsModalOpen(true)}
          className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5 text-indigo-600" />
          <span>HR Settings</span>
        </button>
      </div>

      {/* ======================== 1. HR DASHBOARD ======================== */}
      {section === 'hr' && (
        <div className="space-y-5">
          <div>
            <h2 className="text-xl font-bold text-slate-900">HR Dashboard</h2>
            <p className="text-xs text-slate-500">
              Overview of HR compliance and employee management.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 border-l-4 border-l-red-500 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-600">Expired Documents</span>
                <ShieldAlert className="w-4 h-4 text-red-500" />
              </div>
              <div className="text-2xl font-bold font-mono-num text-red-600">
                {docCompliance.expired.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Require immediate attention</div>
            </div>

            <div className="bg-white border border-slate-200 border-l-4 border-l-amber-500 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-600">Expiring Soon</span>
                <AlertTriangle className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-bold font-mono-num text-amber-600">
                {docCompliance.expiringSoon.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Expiring within {expiryWindowDays} days
              </div>
            </div>

            <div className="bg-white border border-slate-200 border-l-4 border-l-emerald-500 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-600">Active Workforce</span>
                <Users className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold font-mono-num text-slate-900">
                {employees.filter((e) => (e.status || 'Active') === 'Active').length}
                <span className="text-xs font-normal text-slate-400 ml-1.5">
                  / {employees.length} total
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Monthly Base: {formatCurrency(biz.currency, activePayrollEstimate)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 border-l-4 border-l-sky-500 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-600">
                  Claims &amp; Assets
                </span>
                <Briefcase className="w-4 h-4 text-sky-600" />
              </div>
              <div className="text-lg font-bold font-mono-num text-slate-900">
                {formatCurrency(biz.currency, totalPendingClaimsAmt)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Pending Payout · {issuedAssetsCount} Asset(s) Issued
              </div>
            </div>
          </div>

          {/* Quick Actions (matching reference screenshot 1) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900">Quick Actions</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('hr_employees')}
                className="p-4 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer"
              >
                <Users className="w-5 h-5 text-slate-700" />
                <span className="text-xs font-semibold text-slate-900">Manage Employees</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEmpSubTab('expenses');
                  onOpenEmployeesExpenses();
                }}
                className="p-4 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer"
              >
                <Wallet className="w-5 h-5 text-indigo-600" />
                <span className="text-xs font-semibold text-slate-900">Manage Expenses</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  settings.general.employeeAssets
                    ? onNavigate('hr_assets')
                    : onOpenHrSettings()
                }
                className="p-4 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer"
              >
                <FileText className="w-5 h-5 text-slate-700" />
                <span className="text-xs font-semibold text-slate-900">
                  Manage Assets{!settings.general.employeeAssets ? ' (Enable)' : ''}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setHrSettingsModalOpen(true)}
                className="p-4 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer"
              >
                <ShieldAlert className="w-5 h-5 text-slate-700" />
                <span className="text-xs font-semibold text-slate-900">HR Settings</span>
              </button>
            </div>
          </div>

          {/* Document Expiry Watchlist */}
          {(docCompliance.expired.length > 0 || docCompliance.expiringSoon.length > 0) && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900">
                  Document Expiry Watchlist
                </h3>
                <span className="text-[11px] text-slate-500">
                  Window: {expiryWindowDays} days
                </span>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-4 text-left font-semibold">Employee</th>
                    <th className="py-2 px-4 text-left font-semibold">Document</th>
                    <th className="py-2 px-4 text-left font-semibold">Number</th>
                    <th className="py-2 px-4 text-left font-semibold">Expiry Date</th>
                    <th className="py-2 px-4 text-left font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {docCompliance.expired.map(({ emp, doc }) => (
                    <tr key={`exp-${emp.id}-${doc.id}`}>
                      <td className="py-2.5 px-4 font-bold text-slate-900">{emp.name}</td>
                      <td className="py-2.5 px-4 text-slate-700">{doc.docType}</td>
                      <td className="py-2.5 px-4 font-mono-num text-slate-600">
                        {doc.docNumber || '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-red-600 font-semibold">
                        {doc.expiryDate}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 text-[11px] font-semibold">
                          Expired
                        </span>
                      </td>
                    </tr>
                  ))}
                  {docCompliance.expiringSoon.map(({ emp, doc }) => (
                    <tr key={`soon-${emp.id}-${doc.id}`}>
                      <td className="py-2.5 px-4 font-bold text-slate-900">{emp.name}</td>
                      <td className="py-2.5 px-4 text-slate-700">{doc.docType}</td>
                      <td className="py-2.5 px-4 font-mono-num text-slate-600">
                        {doc.docNumber || '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono-num text-amber-600 font-semibold">
                        {doc.expiryDate}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[11px] font-semibold">
                          Expiring Soon
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ======================== 2. EMPLOYEES + EXPENSES & CLAIMS ======================== */}
      {section === 'hr_employees' && (
        <HrEmployeesSection
          biz={biz}
          employees={employees}
          claims={claims}
          masters={masters}
          customFields={customFields}
          codePrefix={codePrefix}
          autoPostCompanyExpense={autoPostCompanyExpense}
          empSubTab={empSubTab}
          setEmpSubTab={setEmpSubTab}
          onUpdateBiz={onUpdateBiz}
        />
      )}

      {/* ======================== 3. HR MASTERS ======================== */}
      {section === 'hr_masters' && (
        <HrMastersSection
          biz={biz}
          masters={masters}
          onUpdateMasters={updateMasters}
          onOpenHrSettings={() => setHrSettingsModalOpen(true)}
        />
      )}

      {/* ======================== 4. CUSTOM FIELDS ======================== */}
      {section === 'hr_custom_fields' && (
        <HrCustomFieldsSection customFields={customFields} onUpdateBiz={onUpdateBiz} />
      )}

      {/* ======================== 5. EMPLOYEE ASSETS ======================== */}
      {section === 'hr_assets' && (
        <HrAssetsSection
          biz={biz}
          employees={employees}
          onBack={() => onNavigate('hr')}
          onUpdateBiz={onUpdateBiz}
        />
      )}

      {/* ======================== 6. PAYROLL PROCESSING & PROFIT & LOSS ======================== */}
      {section === 'hr_payroll' && (
        <HrPayrollSection
          biz={biz}
          employees={employees}
          claims={claims}
          masters={masters}
          dailyWorkingHours={dailyWorkingHours}
          weeklyOffDays={weeklyOffDays}
          autoPostPayrollExpense={autoPostPayrollExpense}
          includeClaimsInPayroll={includeClaimsInPayroll}
          onBack={() => onNavigate('hr')}
          onUpdateBiz={onUpdateBiz}
        />
      )}

      {/* HR Settings Modal (Daily Working Hours + Weekly Off Days) */}
      <HrSettingsModal
        open={hrSettingsModalOpen}
        dailyHours={dailyWorkingHours}
        weeklyOffDays={weeklyOffDays}
        onClose={() => setHrSettingsModalOpen(false)}
        onSave={handleSaveHrAttendanceSettings}
        onOpenAdvancedSettings={onOpenHrSettings}
      />
    </div>
  );
};
