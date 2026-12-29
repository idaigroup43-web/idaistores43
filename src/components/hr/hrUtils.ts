import { BusinessProfile, HrMasterConfig } from '../../types';

export const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const HR_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const DEFAULT_HR_MASTERS: HrMasterConfig = {
  departments: ['Sales', 'Accounts', 'Operations', 'Delivery', 'Administration'],
  designations: ['Manager', 'Cashier', 'Salesman', 'Accountant', 'Delivery Rider', 'Helper'],
  documentTypes: [
    'CNIC / National ID',
    'Passport',
    'Employment Visa',
    'Driving License',
    'Medical Card',
    'Contract',
  ],
  expenseCategories: [
    'Visa & Immigration',
    'Medical & Insurance',
    'Tools & Equipment',
    'Uniform & Gear',
    'Travel & Fuel',
    'Staff Accommodation',
    'Advance / Misc',
  ],
  salaryComponents: [
    { id: 'sc-housing', name: 'Housing / Rent Allowance', kind: 'allowance', calcType: 'fixed', defaultValue: 0 },
    { id: 'sc-transport', name: 'Transport Allowance', kind: 'allowance', calcType: 'fixed', defaultValue: 0 },
    { id: 'sc-advance', name: 'Salary Advance Deduction', kind: 'deduction', calcType: 'fixed', defaultValue: 0 },
  ],
  platforms: [],
  workLocations: [],
};

export function getBizHrMasters(biz: BusinessProfile): HrMasterConfig {
  const m = biz.hrMasters;
  return {
    departments: m?.departments?.length ? m.departments : DEFAULT_HR_MASTERS.departments,
    designations: m?.designations?.length ? m.designations : DEFAULT_HR_MASTERS.designations,
    documentTypes: m?.documentTypes?.length ? m.documentTypes : DEFAULT_HR_MASTERS.documentTypes,
    expenseCategories: m?.expenseCategories?.length
      ? m.expenseCategories
      : DEFAULT_HR_MASTERS.expenseCategories,
    salaryComponents: m?.salaryComponents?.length
      ? m.salaryComponents
      : DEFAULT_HR_MASTERS.salaryComponents,
    platforms: m?.platforms || [],
    workLocations: m?.workLocations || [],
  };
}

export function formatMonthYearLabel(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${HR_MONTHS[m - 1]} ${y}`;
}

export function computeMonthlyWorkingDaysAndHours(
  year: number,
  month1Based: number,
  weeklyOffDays: string[],
  dailyHours: number
): { workingDays: number; scheduledHours: number; calendarDays: number } {
  const daysInMonth = new Date(year, month1Based, 0).getDate();
  const offSet = new Set((weeklyOffDays || []).map((d) => d.trim()));
  let workingDays = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const dt = new Date(year, month1Based - 1, day);
    const dayName = WEEKDAY_NAMES[dt.getDay()];
    if (!offSet.has(dayName)) {
      workingDays += 1;
    }
  }
  const safeHours = Math.max(1, Number(dailyHours) || 8);
  return {
    workingDays: Math.max(1, workingDays),
    scheduledHours: Math.max(1, workingDays * safeHours),
    calendarDays: daysInMonth,
  };
}

export function computeEmployeeProRataWorkingDays(
  year: number,
  month1Based: number,
  joiningDate: string | undefined,
  weeklyOffDays: string[]
): number {
  const daysInMonth = new Date(year, month1Based, 0).getDate();
  const offSet = new Set((weeklyOffDays || []).map((d) => d.trim()));

  let startDay = 1;
  if (joiningDate && /^\d{4}-\d{2}-\d{2}$/.test(joiningDate)) {
    const [jy, jm, jd] = joiningDate.split('-').map(Number);
    if (jy > year || (jy === year && jm > month1Based)) {
      return 0; // Joined after this payroll month
    }
    if (jy === year && jm === month1Based) {
      startDay = Math.max(1, Math.min(daysInMonth + 1, jd));
    }
  }

  let empDays = 0;
  for (let day = startDay; day <= daysInMonth; day++) {
    const dt = new Date(year, month1Based - 1, day);
    const dayName = WEEKDAY_NAMES[dt.getDay()];
    if (!offSet.has(dayName)) {
      empDays += 1;
    }
  }
  return empDays;
}
