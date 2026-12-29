import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Key,
  LogIn,
  Mail,
  MapPin,
  Monitor,
  MoreVertical,
  Package,
  Phone,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Smartphone,
  Trash2,
  Upload,
  User,
  UserCheck,
  UserCog,
  UserMinus,
  Users,
  Wallet,
  Warehouse,
  X,
} from 'lucide-react';
import {
  AppDatabase,
  BusinessProfile,
  BusinessUnitTag,
  CustomRoleRecord,
  CustomRoleTransactionPerm,
  NavSection,
  RolePermLevel,
  SyncedUserRecord,
} from '../types';
import { getBizFirms, todayStr, uid } from '../data/store';
import { ALL_BUSINESS_UNIT_TAGS } from '../utils/staffDeltaSync';
import { formatDeviceLastSeen, removeDeviceSessionList } from '../utils/deviceSession';
import { GoogleDriveBackupCard } from './GoogleDriveBackupCard';

/* =========================================================
   BUILT-IN FIRM USER ROLES (MATCHING image_ee55a426 & image_e55417ee)
   ========================================================= */
export interface BuiltinUserRoleDef {
  id: string;
  name: string;
  desc: string;
  navKeys: string[];
}

export const BUILTIN_USER_ROLES: BuiltinUserRoleDef[] = [
  {
    id: 'builtin-secondary-admin',
    name: 'Secondary Admin',
    desc: 'Near-full access with administrative capabilities',
    navKeys: ['ALL'],
  },
  {
    id: 'builtin-salesman',
    name: 'Salesman',
    desc: 'Can manage sales orders, quotations, and customer interactions',
    navKeys: [
      'sales:sale-order',
      'sales:sale-quotation',
      'sales:proforma-invoice',
      'sales:delivery-challan',
      'parties:all-parties',
    ],
  },
  {
    id: 'builtin-biller',
    name: 'Biller',
    desc: 'Can create and manage invoices and billing operations',
    navKeys: [
      'sales:sale-invoice',
      'sales:pos',
      'sales:sale-return',
      'parties:all-parties',
      'items:all-items',
      'payment:payment-in',
    ],
  },
  {
    id: 'builtin-biller-salesman',
    name: 'Biller and Salesman',
    desc: 'Combined access to both billing and sales operations',
    navKeys: [
      'sales:sale-invoice',
      'sales:pos',
      'sales:sale-order',
      'sales:sale-quotation',
      'sales:proforma-invoice',
      'sales:delivery-challan',
      'sales:sale-return',
      'parties:all-parties',
      'items:all-items',
      'payment:payment-in',
    ],
  },
  {
    id: 'builtin-ca-accountant',
    name: 'CA/Accountant',
    desc: 'Access to accounting, financial reports, and compliance',
    navKeys: [
      'report:main',
      'cash-bank:bank-account',
      'cash-bank:cash-in-hand',
      'accounting:dashboard',
      'accounting:chart-of-accounts',
      'accounting:journal-entries',
    ],
  },
  {
    id: 'builtin-stock-keeper',
    name: 'Stock Keeper',
    desc: 'Manage inventory, stock levels, and warehouse operations',
    navKeys: [
      'items:all-items',
      'purchase:purchase-bill',
      'purchase:purchase-order',
      'purchase:purchase-return',
      'utilities:barcode-generator',
      'utilities:import-item',
      'utilities:update-items-in-bulk',
    ],
  },
  {
    id: 'builtin-ca-edit',
    name: 'CA/Account (Edit Access)',
    desc: 'Full accounting access with editing capabilities',
    navKeys: [
      'report:main',
      'cash-bank:bank-account',
      'cash-bank:cash-in-hand',
      'cash-bank:cod-account',
      'cash-bank:cheque',
      'cash-bank:loan-account',
      'expenses:main',
      'payment:payment-in',
      'payment:payment-out',
    ],
  },
  {
    id: 'builtin-expense-manager',
    name: 'Expense Manager',
    desc: 'Full expense access',
    navKeys: ['expenses:main', 'cash-bank:petty-cash', 'payment:payment-out'],
  },
  {
    id: 'builtin-field-salesman',
    name: 'Field Salesman',
    desc: 'Field Sales Rep Tracked By Location; Can View Items/Parties And Place Orders',
    navKeys: ['sales:sale-order', 'sales:sale-quotation', 'parties:all-parties', 'items:all-items'],
  },
];

/* =========================================================
   ROLE PERMISSION DEFINITIONS (MATCHING ALL SCREENSHOTS)
   ========================================================= */
export const TRANSACTION_TYPES = [
  'Sale Invoice',
  'POS',
  'Sale Order',
  'Production',
  'Sale Return / Cr. Note',
  'Sale Quotation / Estimate',
  'Proforma Invoice',
  'Delivery Challan',
  'Purchase Invoice',
  'Purchase Order',
  'Purchase Return / Dr. Note',
  'Sale FA',
  'Purchase FA',
  'Jewellery Sale',
  'Jewellery Purchase',
  'Job Work Out',
  'Job Work In',
  'Payment-In',
  'Payment-Out',
  'Party',
  'Loyalty Points',
  'Item',
  'Employee Assets',
  'Payroll',
  'Petty Cash',
  'Online Wallets',
  'Accounting',
  'Commission Invoice',
  'TCF',
  'Proposal',
  'Proposal Invoice',
  'Contract',
] as const;

export interface NavGroupDef {
  id: string;
  label: string;
  items: { key: string; label: string }[];
}

export const NAVIGATION_GROUPS: NavGroupDef[] = [
  {
    id: 'SALES',
    label: 'SALES',
    items: [
      { key: 'sales:sale-invoice', label: 'sale-invoice' },
      { key: 'sales:pos', label: 'pos' },
      { key: 'sales:sale-quotation', label: 'sale-quotation' },
      { key: 'sales:proforma-invoice', label: 'proforma-invoice' },
      { key: 'sales:sale-order', label: 'sale-order' },
      { key: 'sales:delivery-challan', label: 'delivery-challan' },
      { key: 'sales:sale-return', label: 'sale-return' },
      { key: 'sales:job-work-out', label: 'job-work-out' },
    ],
  },
  {
    id: 'PARTIES',
    label: 'PARTIES',
    items: [
      { key: 'parties:all-parties', label: 'all-parties' },
      { key: 'parties:loyalty-points', label: 'loyalty-points' },
      { key: 'items:all-items', label: 'items' },
    ],
  },
  {
    id: 'ONLINE-STORE',
    label: 'ONLINE-STORE',
    items: [
      { key: 'online-store:dashboard', label: 'dashboard' },
      { key: 'online-store:manage-items', label: 'manage-items' },
      { key: 'online-store:manage-orders', label: 'manage-orders' },
      { key: 'online-store:reports', label: 'reports' },
    ],
  },
  {
    id: 'PURCHASE',
    label: 'PURCHASE',
    items: [
      { key: 'purchase:purchase-bill', label: 'purchase-bill' },
      { key: 'purchase:purchase-order', label: 'purchase-order' },
      { key: 'purchase:purchase-return', label: 'purchase-return' },
      { key: 'purchase:purchase-fixed-assets', label: 'purchase-fixed-assets' },
    ],
  },
  {
    id: 'JEWELLERY',
    label: 'JEWELLERY',
    items: [
      { key: 'jewellery:jewellery-sale-invoice', label: 'jewellery-sale-invoice' },
      { key: 'jewellery:jewellery-purchase-invoice', label: 'jewellery-purchase-invoice' },
    ],
  },
  {
    id: 'VISA',
    label: 'VISA',
    items: [
      { key: 'visa:visa-documents', label: 'visa-documents' },
      { key: 'visa:visa-dashboard', label: 'visa-dashboard' },
    ],
  },
  {
    id: 'EXPENSES',
    label: 'EXPENSES',
    items: [{ key: 'expenses:main', label: 'expenses' }],
  },
  {
    id: 'OTHER-INCOMES',
    label: 'OTHER-INCOMES',
    items: [{ key: 'other-incomes:main', label: 'other-incomes' }],
  },
  {
    id: 'PAYMENT',
    label: 'PAYMENT',
    items: [
      { key: 'payment:payment-in', label: 'payment-in' },
      { key: 'payment:payment-out', label: 'payment-out' },
    ],
  },
  {
    id: 'REPORT',
    label: 'REPORT',
    items: [{ key: 'report:main', label: 'report' }],
  },
  {
    id: 'CASH-BANK',
    label: 'CASH-BANK',
    items: [
      { key: 'cash-bank:bank-account', label: 'bank-account' },
      { key: 'cash-bank:cash-in-hand', label: 'cash-in-hand' },
      { key: 'cash-bank:cod-account', label: 'cod-account' },
      { key: 'cash-bank:cheque', label: 'cheque' },
      { key: 'cash-bank:loan-account', label: 'loan-account' },
      { key: 'cash-bank:fixed-assets', label: 'fixed-assets' },
      { key: 'cash-bank:petty-cash', label: 'petty-cash' },
      { key: 'cash-bank:online-wallets', label: 'online-wallets' },
    ],
  },
  {
    id: 'UTILITIES',
    label: 'UTILITIES',
    items: [
      { key: 'utilities:backup', label: 'backup' },
      { key: 'utilities:barcode-generator', label: 'barcode-generator' },
      { key: 'utilities:import-item', label: 'import-item' },
      { key: 'utilities:import-parties', label: 'import-parties' },
      { key: 'utilities:update-items-in-bulk', label: 'update-items-in-bulk' },
      { key: 'utilities:export-item', label: 'export-item' },
      { key: 'utilities:export-parties', label: 'export-parties' },
      { key: 'utilities:recycle-bin', label: 'recycle-bin' },
      { key: 'utilities:purchase-limit-settings', label: 'purchase-limit-settings' },
      { key: 'utilities:close-financial-year', label: 'close-financial-year' },
      { key: 'utilities:salesman-tracking', label: 'salesman-tracking' },
    ],
  },
  {
    id: 'HR-PAYROLL',
    label: 'HR-PAYROLL',
    items: [
      { key: 'hr-payroll:dashboard', label: 'dashboard' },
      { key: 'hr-payroll:employees', label: 'employees' },
      { key: 'hr-payroll:hr-masters', label: 'hr-masters' },
      { key: 'hr-payroll:employee-assets', label: 'employee-assets' },
      { key: 'hr-payroll:custom-fields', label: 'custom-fields' },
      { key: 'hr-payroll:payroll', label: 'payroll' },
    ],
  },
  {
    id: 'ACCOUNTING',
    label: 'ACCOUNTING',
    items: [
      { key: 'accounting:dashboard', label: 'dashboard' },
      { key: 'accounting:chart-of-accounts', label: 'chart-of-accounts' },
      { key: 'accounting:journal-entries', label: 'journal-entries' },
      { key: 'accounting:account-statement', label: 'account-statement' },
    ],
  },
  {
    id: 'COMMISSION',
    label: 'COMMISSION',
    items: [
      { key: 'commission:commission-dashboard', label: 'commission-dashboard' },
      { key: 'commission:commission-deals', label: 'commission-deals' },
      { key: 'commission:commission-invoice', label: 'commission-invoice' },
      { key: 'commission:commission-order', label: 'commission-order' },
      { key: 'commission:agents', label: 'agents' },
      { key: 'commission:rule-templates', label: 'rule-templates' },
    ],
  },
  {
    id: 'PROJECTS',
    label: 'PROJECTS',
    items: [
      { key: 'projects:all-projects', label: 'all-projects' },
      { key: 'projects:project-dashboard', label: 'project-dashboard' },
      { key: 'projects:proposal', label: 'proposal' },
      { key: 'projects:contract', label: 'contract' },
    ],
  },
  {
    id: 'SETTINGS',
    label: 'SETTINGS',
    items: [{ key: 'settings:main', label: 'settings' }],
  },
];

export interface ReportGroupDef {
  id: string;
  label: string;
  items: string[];
}

export const REPORT_GROUPS: ReportGroupDef[] = [
  {
    id: 'TRANSACTION REPORTS',
    label: 'TRANSACTION REPORTS',
    items: [
      'Sales Report',
      'Purchase Report',
      'Day Book',
      'All Transactions',
      'Site Cleaning Report',
      'Profit and Loss Report',
      'Bill Wise Profit',
      'Trial Balance Report',
      'Cash Flow',
      'Balance Sheet',
      'POS Salesperson Report',
      'Job Work Report',
      'Agent Commission Report',
    ],
  },
  {
    id: 'PARTY REPORTS',
    label: 'PARTY REPORTS',
    items: [
      'Party Statement',
      'All Parties',
      'Party Monthly Balance',
      'Party Report By Item',
      'Sale Purchase By Party',
      'Sale Purchase By Party Group',
      'Party Wise Profit and Loss',
      'Party Lending Report',
    ],
  },
  {
    id: 'TAX REPORTS',
    label: 'TAX REPORTS',
    items: ['Tax Report', 'Tax Rate Report', 'Sale VAT Report', 'Purchase VAT Report'],
  },
  {
    id: 'ITEM/INVENTORY REPORTS',
    label: 'ITEM/INVENTORY REPORTS',
    items: [
      'Stock Summary',
      'Stock Details',
      'Item Sales Analysis',
      'Low Stock Alert',
      'Stock Summary By Item Category',
      'Sale/Purchase Report By Item Category',
      'Item Wise Discount',
      'Item Report By Party',
      'Item Wise Profit And Loss',
      'Item-wise Sales & Purchase Report',
      'Item Category Wise Profit And Loss',
      'Item Ledger',
      'Item Supplier Analysis',
      'Serial Number Report',
      'Delivery Challan Stock',
      'Item Batch Report',
      'Manufacturing Report',
      'Consumption Report',
      'Stock Transfer Report',
    ],
  },
  {
    id: 'BUSINESS STATUS',
    label: 'BUSINESS STATUS',
    items: [
      'Financial Flow Report',
      'Unified Ledger Statement',
      'Bank Statement',
      'Discount Report',
      'Cleaning Report',
      'Visa Expiry Report',
      'Forex Gain/Loss Report',
    ],
  },
  {
    id: 'EXPENSE REPORTS',
    label: 'EXPENSE REPORTS',
    items: ['Expense', 'Expense Category Report', 'Expense Item Report'],
  },
  {
    id: 'SALE ORDER REPORTS',
    label: 'SALE ORDER REPORTS',
    items: ['Sale/Purchase Orders', 'Sale/Purchase Order Item'],
  },
  {
    id: 'SYNC & SHARE REPORTS',
    label: 'SYNC & SHARE REPORTS',
    items: ['User Transactions'],
  },
  {
    id: 'LOAN REPORTS',
    label: 'LOAN REPORTS',
    items: ['Loan Report'],
  },
  {
    id: 'PROJECT REPORTS',
    label: 'PROJECT REPORTS',
    items: [
      'Project Report',
      'Project Report By Item',
      'Project Report By Party',
      'Project Profitability',
      'Project Budget vs Actual',
      'Project Phase Progress',
    ],
  },
  {
    id: 'CUSTOM REPORTS',
    label: 'CUSTOM REPORTS',
    items: ['Custom Report Builder'],
  },
];

export const ADVANCED_PERMISSION_DEFS = [
  {
    key: 'allowBackdated',
    label: 'Allow Backdated Entries',
    desc: 'User can enter invoices or payments with past dates.',
  },
  {
    key: 'allowPriceBelowCost',
    label: 'Allow Price Edit Below Cost',
    desc: 'User can lower sale rate below purchase price in POS/Invoices.',
  },
  {
    key: 'allowDiscountOverride',
    label: 'Allow Discount Override',
    desc: 'User can apply manual item or bill discounts.',
  },
  {
    key: 'showProfitMargin',
    label: 'Show Profit Margins & Cost Price',
    desc: 'Display purchase price and profit figures to this user.',
  },
  {
    key: 'allowExportData',
    label: 'Allow Export / Download CSV & PDF',
    desc: 'Permit exporting tables and printing statements.',
  },
  {
    key: 'allowShiftClose',
    label: 'Allow POS Shift Close & Cash Drawer',
    desc: 'Permit opening/closing cash shifts in POS counter.',
  },
  {
    key: 'bypassPurchaseLimit',
    label: 'Bypass Purchase Limit Guard',
    desc: 'Allow saving purchases above configured Purchase Limit without admin approval.',
  },
] as const;

export const DEFAULT_CUSTOM_ROLES: CustomRoleRecord[] = [
  {
    id: 'role-sale-counter',
    name: 'SALE COUNTER',
    transactions: {
      POS: { view: 'Allowed', create: 'Allowed', edit: 'Restricted', delete: 'None' },
      'Sale Invoice': { view: 'Allowed', create: 'Allowed', edit: 'Restricted', delete: 'None' },
      'Sale Return / Cr. Note': { view: 'Restricted', create: 'Allowed', edit: 'None', delete: 'None' },
      Party: { view: 'Allowed', create: 'Allowed', edit: 'Restricted', delete: 'None' },
      Item: { view: 'Allowed', create: 'None', edit: 'None', delete: 'None' },
      'Payment-In': { view: 'Allowed', create: 'Allowed', edit: 'None', delete: 'None' },
    },
    navigation: [
      'sales:pos',
      'sales:sale-invoice',
      'sales:sale-return',
      'parties:all-parties',
      'items:all-items',
      'payment:payment-in',
    ],
    reports: ['Sales Report', 'Day Book', 'POS Salesperson Report', 'Stock Summary'],
    advanced: {
      allowDiscountOverride: true,
      allowShiftClose: true,
      allowExportData: true,
    },
  },
  {
    id: 'role-manager',
    name: 'MANAGER',
    transactions: TRANSACTION_TYPES.reduce(
      (acc, t) => ({
        ...acc,
        [t]: { view: 'Allowed', create: 'Allowed', edit: 'Allowed', delete: 'Restricted' },
      }),
      {} as Record<string, CustomRoleTransactionPerm>
    ),
    navigation: NAVIGATION_GROUPS.flatMap((g) => g.items.map((i) => i.key)).filter(
      (k) => k !== 'settings:main' && k !== 'utilities:close-financial-year'
    ),
    reports: REPORT_GROUPS.flatMap((g) => g.items),
    advanced: {
      allowBackdated: true,
      allowDiscountOverride: true,
      showProfitMargin: true,
      allowExportData: true,
      allowShiftClose: true,
    },
  },
];

/* Normalize any legacy permission level to None | Allowed | Restricted */
function normalizePermLevel(val: string | undefined): RolePermLevel {
  if (val === 'Allowed' || val === 'All') return 'Allowed';
  if (val === 'Restricted' || val === 'Own') return 'Restricted';
  return 'None';
}

/* Map APNA ACCOUNT NavSection -> Role navigation keys */
const NAV_SECTION_TO_PERM_KEYS: Partial<Record<NavSection, string[]>> = {
  items: ['items:all-items'],
  godown: ['items:all-items'],
  parties: ['parties:all-parties'],
  loyalty: ['parties:loyalty-points'],
  hr: ['hr-payroll:dashboard'],
  hr_employees: ['hr-payroll:employees'],
  hr_masters: ['hr-payroll:hr-masters'],
  hr_custom_fields: ['hr-payroll:custom-fields'],
  hr_assets: ['hr-payroll:employee-assets'],
  hr_payroll: ['hr-payroll:payroll'],
  sales: ['sales:sale-invoice'],
  sale_quotation: ['sales:sale-quotation'],
  proforma_invoice: ['sales:proforma-invoice'],
  sale_order: ['sales:sale-order'],
  delivery_challan: ['sales:delivery-challan'],
  sale_return: ['sales:sale-return'],
  job_work_out: ['sales:job-work-out'],
  pos: ['sales:pos'],
  store: ['online-store:dashboard', 'online-store:manage-items', 'online-store:manage-orders'],
  delivery_company: ['sales:sale-invoice'],
  travel: ['sales:sale-invoice', 'sales:sale-quotation'],
  purchase: ['purchase:purchase-bill'],
  purchase_order: ['purchase:purchase-order'],
  purchase_return: ['purchase:purchase-return'],
  expenses: ['expenses:main'],
  payment: ['payment:payment-in'],
  payment_out: ['payment:payment-out'],
  report: ['report:main'],
  bank: ['cash-bank:bank-account'],
  cash_payments: ['cash-bank:cash-in-hand'],
  cod_account: ['cash-bank:cod-account'],
  petty_cash: ['cash-bank:petty-cash'],
  cheque: ['cash-bank:cheque'],
  loan_account: ['cash-bank:loan-account'],
  utilities: ['utilities:barcode-generator'],
  import_item: ['utilities:import-item'],
  import_parties: ['utilities:import-parties'],
  bulk_update_items: ['utilities:update-items-in-bulk'],
  export_item: ['utilities:export-item'],
  export_parties: ['utilities:export-parties'],
  recycle_bin: ['utilities:recycle-bin'],
  purchase_limit: ['utilities:purchase-limit-settings'],
  close_fy: ['utilities:close-financial-year'],
  track_salesperson: ['utilities:salesman-tracking'],
  backup: ['utilities:backup'],
  settings: ['settings:main'],
  edit_company: ['settings:main'],
};

export function isNavAllowedForRole(
  role: CustomRoleRecord | undefined,
  sec: NavSection,
  roleId?: string
): boolean {
  if (sec === 'home') return true;
  if (!role && roleId) {
    const builtin = BUILTIN_USER_ROLES.find((b) => b.id === roleId);
    if (builtin) {
      if (builtin.navKeys.includes('ALL')) return sec !== 'settings';
      const keys = NAV_SECTION_TO_PERM_KEYS[sec];
      if (!keys) return true;
      return keys.some((k) => builtin.navKeys.includes(k));
    }
  }
  if (!role) return true;
  const keys = NAV_SECTION_TO_PERM_KEYS[sec];
  if (!keys || keys.length === 0) return true;
  if (!role.navigation || role.navigation.length === 0) return false;
  return keys.some((k) => role.navigation.includes(k));
}

function createEmptyRoleDraft(name = ''): CustomRoleRecord {
  return {
    id: uid(),
    name,
    transactions: {},
    navigation: [],
    reports: [],
    advanced: {},
  };
}

function renderBuiltinRoleIcon(id: string) {
  switch (id) {
    case 'builtin-secondary-admin':
      return <UserCog className="w-4 h-4 text-slate-600 shrink-0" />;
    case 'builtin-salesman':
      return <User className="w-4 h-4 text-slate-600 shrink-0" />;
    case 'builtin-biller':
      return <Eye className="w-4 h-4 text-slate-700 shrink-0" />;
    case 'builtin-biller-salesman':
      return <Users className="w-4 h-4 text-slate-600 shrink-0" />;
    case 'builtin-ca-accountant':
      return <Briefcase className="w-4 h-4 text-slate-700 shrink-0" />;
    case 'builtin-stock-keeper':
      return <Package className="w-4 h-4 text-slate-600 shrink-0" />;
    case 'builtin-ca-edit':
      return <Receipt className="w-4 h-4 text-rose-500 shrink-0" />;
    case 'builtin-expense-manager':
      return <Wallet className="w-4 h-4 text-emerald-600 shrink-0" />;
    case 'builtin-field-salesman':
      return <MapPin className="w-4 h-4 text-cyan-600 shrink-0" />;
    default:
      return <UserCheck className="w-4 h-4 text-slate-600 shrink-0" />;
  }
}

/* =========================================================
   MAIN COMPONENT
   ========================================================= */
interface SyncShareModuleProps {
  db: AppDatabase;
  biz: BusinessProfile;
  loginEmail?: string;
  registeredPhone?: string;
  licenseLabel?: string;
  licenseIsActive?: boolean;
  currentDeviceId?: string;
  payloadSizeBytes?: number;
  activeSessionUser: SyncedUserRecord | null;
  isStaffCloudLinked?: boolean;
  cloudSyncStatus?: {
    state: 'idle' | 'syncing' | 'synced' | 'warning' | 'offline' | 'error';
    message?: string;
    lastSyncedAt?: number;
    bytes?: number;
  };
  onPullFromCloud?: () => Promise<void>;
  onForcePushToCloud?: () => Promise<void>;
  onUpdateBiz: (updater: (b: BusinessProfile) => BusinessProfile) => void;
  onRestoreDatabase: (next: AppDatabase) => void;
  onClearDemoData?: () => void;
  onExportTransactionsCSV: () => void;
  onSwitchUserSession: (user: SyncedUserRecord | null) => void;
  onSyncStaffUserToCloud?: (user: SyncedUserRecord, previousEmail?: string) => void;
  onRemoveStaffUserFromCloud?: (user: SyncedUserRecord) => void;
  onSyncAllRolesAndUsersToCloud?: (nextBiz: BusinessProfile) => void;
  onRemoveDeviceSession?: (deviceId: string) => void;
  onUpdateCurrentDeviceLocation?: (patch: { location: string; timezone?: string; lat?: number; lng?: number }) => void;
}

export const SyncShareModule: React.FC<SyncShareModuleProps> = ({
  db,
  biz,
  loginEmail,
  registeredPhone,
  licenseLabel,
  licenseIsActive = true,
  currentDeviceId,
  payloadSizeBytes = 0,
  activeSessionUser,
  isStaffCloudLinked = false,
  cloudSyncStatus,
  onPullFromCloud,
  onForcePushToCloud,
  onUpdateBiz,
  onRestoreDatabase,
  onClearDemoData,
  onExportTransactionsCSV,
  onSwitchUserSession,
  onSyncStaffUserToCloud,
  onRemoveStaffUserFromCloud,
  onSyncAllRolesAndUsersToCloud,
  onRemoveDeviceSession,
  onUpdateCurrentDeviceLocation,
}) => {
  const [manualSyncing, setManualSyncing] = useState(false);
  const [showDevicesRecord, setShowDevicesRecord] = useState(true);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [locUpdating, setLocUpdating] = useState(false);
  const cleanLoginEmail = (loginEmail || '').trim();
  const savedSyncEmail = (biz.syncSettings?.accountEmail || '').trim();
  const validSavedSyncEmail =
    savedSyncEmail && !savedSyncEmail.toLowerCase().endsWith('@apnaaccount.pk')
      ? savedSyncEmail
      : '';
  const effectiveAccountEmail =
    cleanLoginEmail || validSavedSyncEmail || (biz.email || '').trim();

  const syncSettings = {
    cloudSyncEnabled: biz.syncSettings?.cloudSyncEnabled ?? true,
    mode: (biz.syncSettings?.mode || 'Cloud') as 'Cloud' | 'Local',
    syncCode: biz.syncSettings?.syncCode || '97184343',
    accountEmail: effectiveAccountEmail,
  };
  const customRoles =
    biz.customRoles && biz.customRoles.length > 0 ? biz.customRoles : DEFAULT_CUSTOM_ROLES;
  const syncedUsers = biz.syncedUsers || [];

  const [toastMsg, setToastMsg] = useState('');
  const [openMenuId, setOpenMenuId] = useState('');
  const [attachLicenseUser, setAttachLicenseUser] = useState<SyncedUserRecord | null>(null);
  const [saveAsModalOpen, setSaveAsModalOpen] = useState(false);
  const [saveAsFileName, setSaveAsFileName] = useState('');

  // Add User to Firm / Manage Permissions Modal (matching image_ee55a426 & image_e55417ee)
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [uOtpVia, setUOtpVia] = useState<'sms' | 'email'>('sms');
  const [uPhone, setUPhone] = useState('');
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uUserId, setUUserId] = useState('');
  const [uPassword, setUPassword] = useState('1234');
  const [uShowPass, setUShowPass] = useState(false);
  const [uRoleId, setURoleId] = useState('builtin-biller');
  const [uBizMode, setUBizMode] = useState<'all' | 'specific'>('all');
  const [uSelectedBizIds, setUSelectedBizIds] = useState<string[]>([]);
  const [uFirmMode, setUFirmMode] = useState<'all' | 'specific'>('all');
  const [uSelectedFirmIds, setUSelectedFirmIds] = useState<string[]>([]);
  const [uBusinessMode, setUBusinessMode] = useState<'all' | 'specific'>('all');
  const [uSelectedBusinessUnits, setUSelectedBusinessUnits] = useState<BusinessUnitTag[]>([]);
  const [uGodownMode, setUGodownMode] = useState<'all' | 'specific'>('all');
  const [uSelectedGodowns, setUSelectedGodowns] = useState<string[]>([]);
  const [uActive, setUActive] = useState(true);
  const [userFormErr, setUserFormErr] = useState('');

  // Manage Custom Roles Modal
  const [rolesModalOpen, setRolesModalOpen] = useState(false);
  const [selectedRoleId, setSelectedRoleId] = useState<string>(customRoles[0]?.id || '');
  const [roleDraft, setRoleDraft] = useState<CustomRoleRecord>(
    () => customRoles[0] || createEmptyRoleDraft('')
  );
  const [roleTab, setRoleTab] = useState<'transactions' | 'navigation' | 'reports' | 'advanced'>(
    'transactions'
  );
  const [roleSaveStatus, setRoleSaveStatus] = useState('');

  const flashToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3200);
  };

  const godownList = useMemo(() => {
    const arr = (biz.godowns || []).filter(Boolean);
    return arr.length > 0 ? arr : ['Main Store', 'Warehouse 1'];
  }, [biz.godowns]);

  const firmsList = useMemo(() => getBizFirms(biz), [biz]);
  const allCompanies = useMemo(() => db.businesses || [biz], [db.businesses, biz]);

  // License tracking: 1 Desktop + 1 Mobile included
  const desktopUsed = syncedUsers.filter((u) => u.licenseAttached === 'desktop').length;
  const mobileUsed = syncedUsers.filter((u) => u.licenseAttached === 'mobile').length;
  const desktopRemaining = Math.max(0, 1 - desktopUsed);
  const mobileRemaining = Math.max(0, 1 - mobileUsed);

  const ensureRolesSeeded = (b: BusinessProfile): CustomRoleRecord[] =>
    b.customRoles && b.customRoles.length > 0 ? b.customRoles : DEFAULT_CUSTOM_ROLES;

  const toggleCloudSync = () => {
    onUpdateBiz((b) => {
      const cur = b.syncSettings || syncSettings;
      const nextEnabled = !cur.cloudSyncEnabled;
      return {
        ...b,
        syncSettings: {
          ...cur,
          cloudSyncEnabled: nextEnabled,
          mode: nextEnabled ? 'Cloud' : 'Local',
        },
      };
    });
  };

  const regenerateSyncCode = () => {
    const nextCode = String(Math.floor(10000000 + Math.random() * 89999999));
    onUpdateBiz((b) => ({
      ...b,
      syncSettings: {
        ...(b.syncSettings || syncSettings),
        syncCode: nextCode,
      },
    }));
    flashToast(`New Sync ID generated: ${nextCode}`);
  };

  const openAddUserModal = () => {
    setEditingUserId(null);
    setUOtpVia('email');
    setUPhone('');
    setUName('');
    setUEmail('');
    setUUserId('');
    setUPassword('1234');
    setURoleId('builtin-biller');
    setUBizMode(allCompanies.length > 1 ? 'specific' : 'all');
    setUSelectedBizIds(allCompanies.length > 1 ? [biz.id] : []);
    setUFirmMode('all');
    setUSelectedFirmIds([]);
    setUBusinessMode('all');
    setUSelectedBusinessUnits([]);
    setUGodownMode('all');
    setUSelectedGodowns([]);
    setUActive(true);
    setUserFormErr('');
    setUserModalOpen(true);
  };

  const openEditUserModal = (user: SyncedUserRecord) => {
    setEditingUserId(user.id);
    setUOtpVia(user.otpVia || 'email');
    setUPhone(user.phone || '');
    setUName(user.name || '');
    setUEmail(user.email || '');
    setUUserId(user.userId || '');
    setUPassword(user.password || '1234');
    setURoleId(user.roleId || 'builtin-biller');
    setUBizMode(user.allowedBizMode || 'all');
    setUSelectedBizIds(user.allowedBizIds || [biz.id]);
    setUFirmMode(user.firmMode || 'all');
    setUSelectedFirmIds(user.allowedFirmIds || []);
    setUBusinessMode(user.businessMode || 'all');
    setUSelectedBusinessUnits(user.allowedBusinessUnits || []);
    setUGodownMode(user.godownMode || (user.godown && user.godown !== 'All Godowns' ? 'specific' : 'all'));
    setUSelectedGodowns(user.godowns || (user.godown && user.godown !== 'All Godowns' ? [user.godown] : []));
    setUActive(user.active);
    setUserFormErr('');
    setOpenMenuId('');
    setUserModalOpen(true);
  };

  const resolveRoleName = (roleId: string): string => {
    const builtin = BUILTIN_USER_ROLES.find((b) => b.id === roleId);
    if (builtin) return builtin.name.toUpperCase();
    const custom = customRoles.find((c) => c.id === roleId);
    return custom ? custom.name.toUpperCase() : 'SALE COUNTER';
  };

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = uPhone.trim();
    const cleanEmail = uEmail.trim().toLowerCase();
    const cleanName = uName.trim() || cleanPhone || cleanEmail.split('@')[0] || 'Counter User';
    const cleanUserId = (uUserId.trim() || cleanPhone || cleanEmail || cleanName.toLowerCase().replace(/\s+/g, '')).trim();

    if (!cleanPhone && !cleanEmail && !uUserId.trim()) {
      setUserFormErr('Please enter Staff Google Email (for mobile/PC login), Phone Number, or User ID.');
      return;
    }
    if (cleanEmail && effectiveAccountEmail && cleanEmail === effectiveAccountEmail.toLowerCase()) {
      setUserFormErr('Staff Google Email Main Owner email se alag honi chahiye.');
      return;
    }
    if (uBizMode === 'specific' && uSelectedBizIds.length === 0) {
      setUserFormErr('Please select at least 1 Company or choose All Companies.');
      return;
    }
    if (uFirmMode === 'specific' && uSelectedFirmIds.length === 0) {
      setUserFormErr('Please select at least 1 Firm / Branch or choose All Firms.');
      return;
    }
    if (uBusinessMode === 'specific' && uSelectedBusinessUnits.length === 0) {
      setUserFormErr('Please select at least 1 Business Unit or choose All Business Units.');
      return;
    }
    if (uGodownMode === 'specific' && uSelectedGodowns.length === 0) {
      setUserFormErr('Please select at least 1 Godown or choose All Godowns.');
      return;
    }
    if (cleanUserId.toLowerCase() === db.auth.username.toLowerCase()) {
      setUserFormErr('This User ID conflicts with the main Admin username.');
      return;
    }
    const duplicate = syncedUsers.find(
      (u) => u.id !== editingUserId && u.userId.toLowerCase() === cleanUserId.toLowerCase()
    );
    if (duplicate) {
      setUserFormErr('Another synced user already uses this User ID.');
      return;
    }
    if (cleanEmail) {
      const dupEmail = syncedUsers.find(
        (u) => u.id !== editingUserId && (u.email || '').trim().toLowerCase() === cleanEmail
      );
      if (dupEmail) {
        setUserFormErr('Another staff user already uses this Google Email.');
        return;
      }
    }

    const godownDisplay =
      uGodownMode === 'all'
        ? 'All Godowns'
        : uSelectedGodowns.length > 0
          ? uSelectedGodowns.join(', ')
          : godownList[0];

    const existingUser = syncedUsers.find((u) => u.id === editingUserId);
    const nextUser: SyncedUserRecord = {
      id: editingUserId || uid(),
      name: cleanName,
      userId: cleanUserId,
      password: uPassword || '1234',
      phone: cleanPhone,
      email: cleanEmail,
      otpVia: uOtpVia,
      roleId: uRoleId,
      roleName: resolveRoleName(uRoleId),
      allowedBizMode: uBizMode,
      allowedBizIds: uBizMode === 'specific' ? uSelectedBizIds : [],
      firmMode: uFirmMode,
      allowedFirmIds: uFirmMode === 'specific' ? uSelectedFirmIds : [],
      businessMode: uBusinessMode,
      allowedBusinessUnits: uBusinessMode === 'specific' ? uSelectedBusinessUnits : [],
      godownMode: uGodownMode,
      godown: godownDisplay,
      godowns: uGodownMode === 'specific' ? uSelectedGodowns : [],
      licenseAttached: existingUser?.licenseAttached || 'none',
      active: uActive,
      createdAt: existingUser?.createdAt || todayStr(),
    };

    onUpdateBiz((b) => {
      const roles = ensureRolesSeeded(b);
      const list = b.syncedUsers || [];
      return {
        ...b,
        customRoles: roles,
        syncedUsers: editingUserId
          ? list.map((u) => (u.id === editingUserId ? nextUser : u))
          : [...list, nextUser],
      };
    });

    onSyncStaffUserToCloud?.(nextUser, existingUser?.email);
    setUserModalOpen(false);
    flashToast(
      editingUserId
        ? `Updated permissions & cloud link for "${nextUser.name}" (${nextUser.roleName})`
        : cleanEmail
          ? `Staff "${nextUser.name}" linked! Staff can now open ${window.location.origin} & tap Customer Login with ${cleanEmail}.`
          : `User "${nextUser.name}" added! Login ID: ${nextUser.userId} | Password: ${nextUser.password}`
    );
  };

  /* Open Custom Roles Modal */
  const openRolesModal = () => {
    if (!biz.customRoles || biz.customRoles.length === 0) {
      onUpdateBiz((b) => ({ ...b, customRoles: DEFAULT_CUSTOM_ROLES }));
    }
    const first = customRoles[0] || createEmptyRoleDraft('');
    setSelectedRoleId(first.id);
    setRoleDraft(JSON.parse(JSON.stringify(first)) as CustomRoleRecord);
    setRoleTab('transactions');
    setRoleSaveStatus('');
    setRolesModalOpen(true);
  };

  const selectRoleForEdit = (role: CustomRoleRecord) => {
    setSelectedRoleId(role.id);
    setRoleDraft(JSON.parse(JSON.stringify(role)) as CustomRoleRecord);
    setRoleSaveStatus('');
  };

  const handleCreateNewRole = () => {
    const fresh = createEmptyRoleDraft('');
    setSelectedRoleId(fresh.id);
    setRoleDraft(fresh);
    setRoleTab('transactions');
    setRoleSaveStatus('');
  };

  const handleSaveCustomRole = () => {
    const cleanName = roleDraft.name.trim();
    if (!cleanName) {
      setRoleSaveStatus('Please enter a Role Name first.');
      return;
    }
    const normalized: CustomRoleRecord = {
      ...roleDraft,
      name: cleanName.toUpperCase(),
    };
    onUpdateBiz((b) => {
      const existing = ensureRolesSeeded(b);
      const found = existing.some((r) => r.id === normalized.id);
      const nextRoles = found
        ? existing.map((r) => (r.id === normalized.id ? normalized : r))
        : [...existing, normalized];
      const nextUsers = (b.syncedUsers || []).map((u) =>
        u.roleId === normalized.id ? { ...u, roleName: normalized.name } : u
      );
      const nextBiz = { ...b, customRoles: nextRoles, syncedUsers: nextUsers };
      onSyncAllRolesAndUsersToCloud?.(nextBiz);
      return nextBiz;
    });
    setRoleDraft(normalized);
    setSelectedRoleId(normalized.id);
    setRoleSaveStatus(`Saved role "${normalized.name}"!`);
    setTimeout(() => setRoleSaveStatus(''), 2500);
  };

  const handleDeleteCustomRole = (id: string) => {
    onUpdateBiz((b) => {
      const existing = ensureRolesSeeded(b);
      const remaining = existing.filter((r) => r.id !== id);
      return { ...b, customRoles: remaining };
    });
    if (selectedRoleId === id) {
      const next = customRoles.find((r) => r.id !== id) || createEmptyRoleDraft('');
      setSelectedRoleId(next.id);
      setRoleDraft(JSON.parse(JSON.stringify(next)) as CustomRoleRecord);
    }
  };

  const setTxnPerm = (
    txnType: string,
    field: keyof CustomRoleTransactionPerm,
    val: RolePermLevel
  ) => {
    setRoleDraft((prev) => {
      const curRaw = prev.transactions[txnType];
      const current: CustomRoleTransactionPerm = curRaw
        ? {
            view: normalizePermLevel(curRaw.view),
            create: normalizePermLevel(curRaw.create),
            edit: normalizePermLevel(curRaw.edit),
            delete: normalizePermLevel(curRaw.delete),
          }
        : { view: 'None', create: 'None', edit: 'None', delete: 'None' };
      return {
        ...prev,
        transactions: {
          ...prev.transactions,
          [txnType]: { ...current, [field]: val },
        },
      };
    });
  };

  const toggleNavItem = (key: string) => {
    setRoleDraft((prev) => {
      const has = prev.navigation.includes(key);
      return {
        ...prev,
        navigation: has ? prev.navigation.filter((k) => k !== key) : [...prev.navigation, key],
      };
    });
  };

  const toggleNavGroup = (group: NavGroupDef) => {
    const keys = group.items.map((i) => i.key);
    const allChecked = keys.every((k) => roleDraft.navigation.includes(k));
    setRoleDraft((prev) => ({
      ...prev,
      navigation: allChecked
        ? prev.navigation.filter((k) => !keys.includes(k))
        : Array.from(new Set([...prev.navigation, ...keys])),
    }));
  };

  const toggleReportItem = (item: string) => {
    setRoleDraft((prev) => {
      const has = prev.reports.includes(item);
      return {
        ...prev,
        reports: has ? prev.reports.filter((r) => r !== item) : [...prev.reports, item],
      };
    });
  };

  const toggleReportGroup = (group: ReportGroupDef) => {
    const allChecked = group.items.every((i) => roleDraft.reports.includes(i));
    setRoleDraft((prev) => ({
      ...prev,
      reports: allChecked
        ? prev.reports.filter((i) => !group.items.includes(i))
        : Array.from(new Set([...prev.reports, ...group.items])),
    }));
  };

  const triggerJsonDownload = (fileName: string) => {
    const cleanName = fileName.trim().endsWith('.json')
      ? fileName.trim()
      : `${fileName.trim() || 'Complete_Backup'}.json`;
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = cleanName;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const downloadSyncPackage = () => {
    triggerJsonDownload(`MBS_Complete_Backup_${syncSettings.syncCode}_${todayStr()}.json`);
    flashToast('Complete software backup (.json) downloaded!');
  };

  const handleSaveAsBackup = async () => {
    const bizSlug = biz.name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Business';
    const suggestedName = `Complete_Backup_${bizSlug}_${todayStr()}.json`;
    const picker = (window as unknown as {
      showSaveFilePicker?: (opts: {
        suggestedName?: string;
        types?: { description: string; accept: Record<string, string[]> }[];
      }) => Promise<{
        createWritable: () => Promise<{
          write: (data: string) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }>;
    }).showSaveFilePicker;

    if (typeof picker === 'function') {
      try {
        const handle = await picker({
          suggestedName,
          types: [{ description: 'JSON Complete Backup', accept: { 'application/json': ['.json'] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(JSON.stringify(db, null, 2));
        await writable.close();
        flashToast('Complete software backup saved to your chosen folder!');
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        // Fall through to Save As filename dialog when blocked in embedded browser
      }
    }

    setSaveAsFileName(suggestedName);
    setSaveAsModalOpen(true);
  };

  const handleRestoreSyncFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as AppDatabase;
        if (parsed.businesses && parsed.auth) {
          onRestoreDatabase(parsed);
          flashToast('Sync & Backup successfully restored on this PC!');
        } else {
          flashToast('Invalid Sync / Backup file format.');
        }
      } catch {
        flashToast('Could not read Sync / Backup file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4">
      {toastMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center justify-between">
          <span>{toastMsg}</span>
          <button
            type="button"
            onClick={() => setToastMsg('')}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TOP HEADER BAR (MATCHING image_46b6ecfd.png) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-base font-bold text-slate-900">Sync &amp; Share</h2>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 ${
              syncSettings.cloudSyncEnabled
                ? 'bg-slate-200/80 text-slate-700'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            <Clock className="w-3 h-3" />
            {syncSettings.cloudSyncEnabled ? 'Sync Enabled' : 'Local Mode'}
          </span>
          {activeSessionUser && (
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px] font-bold">
              Active User: {activeSessionUser.name} ({activeSessionUser.roleName})
            </span>
          )}
        </div>

        {!isStaffCloudLinked && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openRolesModal}
              className="px-3.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold rounded-full flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-slate-600" />
              Manage Custom Roles
            </button>

            <button
              type="button"
              onClick={openAddUserModal}
              className="px-3.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold rounded-full flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-slate-600" />
              Add User
            </button>
          </div>
        )}
      </div>

      {/* CURRENTLY LOGGED IN & CLOUD SYNC CARD */}
      {(() => {
        const displayPhone = (registeredPhone || biz.phone || '').trim();
        const devicesList = (biz.deviceSessions || [])
          .filter((d) => d && d.deleted !== true)
          .slice()
          .sort((a, b) => {
            if (a.status === 'active' && b.status !== 'active') return -1;
            if (b.status === 'active' && a.status !== 'active') return 1;
            return (b.lastActiveAt || b.updatedAt || 0) - (a.lastActiveAt || a.updatedAt || 0);
          });
        const activeDevices = devicesList.filter((d) => d.status === 'active');
        const activeDesktopCount = activeDevices.filter((d) => d.deviceType === 'desktop').length;
        const activeMobileCount = activeDevices.filter((d) => d.deviceType === 'mobile').length;

        const usedKb = Math.max(
          0,
          Math.round(((cloudSyncStatus?.bytes || payloadSizeBytes || 0) / 1024))
        );
        const st = cloudSyncStatus?.state || 'idle';
        const isSizeWarn = st === 'warning' || usedKb >= 684;
        const syncTimeStr = cloudSyncStatus?.lastSyncedAt
          ? new Date(cloudSyncStatus.lastSyncedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })
          : '';
        const statusBadgeCls =
          st === 'error'
            ? 'bg-rose-50 border-rose-200 text-rose-700'
            : st === 'warning'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : st === 'offline'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : st === 'syncing'
                  ? 'bg-sky-50 border-sky-200 text-sky-700'
                  : st === 'synced'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-slate-50 border-slate-200 text-slate-600';
        const rawStatusErr = (cloudSyncStatus?.message || '').trim();
        const formattedStatusErr = (() => {
          if (!rawStatusErr) return 'Sync Error (Saved Locally)';
          if (rawStatusErr.startsWith('{')) {
            try {
              const parsed = JSON.parse(rawStatusErr) as { error?: string };
              if (parsed.error && /permission/i.test(parsed.error)) {
                return 'Cloud permission expired — please sign out & sign in again';
              }
              return parsed.error || 'Sync Error (Saved Locally)';
            } catch {
              return 'Sync Error (Saved Locally)';
            }
          }
          return rawStatusErr;
        })();
        const statusLabel =
          st === 'error'
            ? formattedStatusErr
            : st === 'warning'
              ? `Near 1 MiB Limit${syncTimeStr ? ` (${syncTimeStr})` : ''}`
              : st === 'offline'
                ? 'Offline (Writes Paused)'
                : st === 'syncing'
                  ? 'Syncing...'
                  : st === 'synced'
                    ? `Synced${syncTimeStr ? ` (${syncTimeStr})` : ''}`
                    : syncSettings.cloudSyncEnabled
                      ? 'Ready to Sync'
                      : 'Local Only';

        return (
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              {/* LEFT SIDE: Registered Mobile, Single-Line Account + Backup Sync ID & Single-Row Status Pills */}
              <div className="space-y-2.5 min-w-0 flex-1">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500">
                    Currently logged in registered mobile number:
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-teal-600 shrink-0" />
                    <span className="text-lg font-bold text-slate-900 font-mono-num tracking-tight">
                      {displayPhone || 'Not registered yet'}
                    </span>
                    {displayPhone && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(displayPhone);
                          flashToast('Registered mobile number copied!');
                        }}
                        title="Copy registered mobile number"
                        className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Single-line Account + Backup Sync ID */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex flex-wrap items-center gap-x-1">
                    <span>Account:</span>
                    <span className="font-semibold text-slate-800">{biz.name}</span>
                    {syncSettings.accountEmail ? (
                      <span className="font-semibold text-teal-700">
                        ({syncSettings.accountEmail})
                      </span>
                    ) : (
                      <span className="text-slate-400">(No email linked)</span>
                    )}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">&bull;</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span>Backup Sync ID:</span>
                    <span className="font-bold text-slate-800 font-mono-num">
                      {activeSessionUser ? activeSessionUser.userId : syncSettings.syncCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(
                          activeSessionUser ? activeSessionUser.userId : syncSettings.syncCode
                        );
                        flashToast('Backup Sync ID copied!');
                      }}
                      title="Copy Backup Sync ID"
                      className="p-0.5 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {!activeSessionUser && (
                      <button
                        type="button"
                        onClick={regenerateSyncCode}
                        title="Refresh Backup Sync ID"
                        className="p-0.5 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </span>
                </div>

                {/* Single-row Status Pills matching MBS Accounts */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 shadow-2xs">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        activeDevices.length > 0 ? 'bg-emerald-400' : 'bg-slate-300'
                      }`}
                    />
                    <Monitor className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span>{activeDesktopCount} Desktop</span>
                    <span className="text-slate-300">&bull;</span>
                    <Smartphone className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span>{activeMobileCount} Mobile Online</span>
                  </span>
                  <span
                    className={`inline-flex items-center px-3 py-1 rounded-full border text-[11px] font-semibold ${
                      licenseIsActive
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-rose-50 border-rose-200 text-rose-700'
                    }`}
                  >
                    {licenseLabel || 'License: Active'}
                  </span>
                  <span
                    className={`inline-flex items-center px-3 py-1 rounded-full border text-[11px] font-semibold ${statusBadgeCls}`}
                  >
                    {statusLabel}
                  </span>
                  <span
                    className={`inline-flex items-center px-3 py-1 rounded-full border text-[11px] font-semibold font-mono-num ${
                      isSizeWarn
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    Size: {usedKb.toLocaleString()} KB / 1,024 KB
                  </span>
                </div>
              </div>

              {/* RIGHT SIDE: Clean Cloud Sync Toggle + Auto-Merge Note */}
              <div className="space-y-2 text-left lg:text-right shrink-0 lg:max-w-[290px] w-full lg:w-auto">
                <div className="inline-flex items-center gap-3 px-4 py-2.5 border border-slate-200 rounded-xl bg-white shadow-2xs">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={syncSettings.cloudSyncEnabled}
                    onClick={toggleCloudSync}
                    className={`w-11 h-6 rounded-full relative transition-colors cursor-pointer ${
                      syncSettings.cloudSyncEnabled ? 'bg-teal-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`w-4.5 h-4.5 bg-white rounded-full shadow absolute top-0.75 transition-all ${
                        syncSettings.cloudSyncEnabled ? 'left-5.5' : 'left-0.75'
                      }`}
                    />
                  </button>
                  <span className="text-xs font-bold text-slate-800 whitespace-nowrap">
                    Cloud Sync: {syncSettings.cloudSyncEnabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {syncSettings.cloudSyncEnabled
                    ? 'ON: Auto-merges records by ID & timestamp across all PC/Mobile devices on this email.'
                    : 'OFF: Auto-sync paused. Changes save only on this browser until re-enabled.'}
                </p>
              </div>
            </div>

            {/* LOGGED-IN DEVICES RECORD SECTION */}
            <div className="border-t border-slate-100 pt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900">
                  Logged-In Devices Record ({activeDevices.length} active)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowDevicesRecord((v) => !v)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  {showDevicesRecord ? 'Hide' : 'Show'}
                </button>
              </div>

              {showDevicesRecord && (
                <>
                  {activeDevices.length === 0 ? (
                    <div className="text-[11px] text-slate-400 py-2">
                      No active devices right now. Logged-out devices are automatically removed.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {activeDevices.map((dev) => {
                        const isCurrent = Boolean(currentDeviceId && dev.id === currentDeviceId);
                        const lastSeen = formatDeviceLastSeen(
                          dev.lastActiveAt,
                          'active',
                          isCurrent
                        );
                        return (
                          <button
                            key={dev.id}
                            type="button"
                            onClick={() => setSelectedDeviceId(dev.id)}
                            title="Click to view device name & location details"
                            className="w-full text-left flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border bg-emerald-50/40 border-emerald-200 hover:border-emerald-400 hover:bg-emerald-50/80 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="shrink-0">
                                {dev.deviceType === 'mobile' ? (
                                  <Smartphone className="w-4 h-4 text-emerald-600" />
                                ) : (
                                  <Monitor className="w-4 h-4 text-emerald-600" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  {dev.label}
                                  {isCurrent ? ' (This Device)' : ''}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {dev.deviceType === 'mobile' ? 'Mobile' : 'Desktop'} &bull; {lastSeen}
                                  {dev.location ? ` • ${dev.location}` : ''}
                                </div>
                              </div>
                            </div>
                            <span className="shrink-0 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-100 text-emerald-800">
                              Active
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedDeviceId && (() => {
                    const dev = activeDevices.find((d) => d.id === selectedDeviceId);
                    if (!dev) return null;
                    const isCurrent = Boolean(currentDeviceId && dev.id === currentDeviceId);
                    const lastSeen = formatDeviceLastSeen(dev.lastActiveAt, 'active', isCurrent);
                    return (
                      <div
                        className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4"
                        onClick={() => setSelectedDeviceId(null)}
                      >
                        <div
                          className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              {dev.deviceType === 'mobile' ? (
                                <Smartphone className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <Monitor className="w-4 h-4 text-emerald-600" />
                              )}
                              <h4 className="text-sm font-bold text-slate-900">Active Device Details</h4>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedDeviceId(null)}
                              className="text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="p-5 space-y-3 text-xs">
                            <div className="flex justify-between gap-3">
                              <span className="text-slate-500 font-medium">Device Name</span>
                              <span className="text-slate-900 font-bold text-right">{dev.label}</span>
                            </div>
                            <div className="flex justify-between gap-3">
                              <span className="text-slate-500 font-medium">Type / OS</span>
                              <span className="text-slate-800 font-semibold text-right">
                                {dev.deviceType === 'mobile' ? 'Mobile' : 'Desktop'} · {dev.os} · {dev.browser}
                              </span>
                            </div>
                            <div className="flex justify-between gap-3 items-start">
                              <span className="text-slate-500 font-medium inline-flex items-center gap-1 shrink-0">
                                <MapPin className="w-3.5 h-3.5 text-emerald-600" /> Location
                              </span>
                              <span className="text-slate-900 font-semibold text-right">
                                {dev.location || dev.timezone || 'Location not detected yet'}
                                {typeof dev.lat === 'number' && typeof dev.lng === 'number' && (
                                  <span className="block text-[10px] font-mono-num text-slate-500 mt-0.5">
                                    {dev.lat.toFixed(5)}, {dev.lng.toFixed(5)}
                                  </span>
                                )}
                              </span>
                            </div>
                            {dev.email && (
                              <div className="flex justify-between gap-3">
                                <span className="text-slate-500 font-medium">Account</span>
                                <span className="text-slate-800 font-semibold truncate text-right">{dev.email}</span>
                              </div>
                            )}
                            <div className="flex justify-between gap-3">
                              <span className="text-slate-500 font-medium">Signed In</span>
                              <span className="text-slate-800 font-mono-num text-right">
                                {new Date(dev.signedInAt || dev.lastActiveAt).toLocaleString()}
                              </span>
                            </div>
                            <div className="flex justify-between gap-3">
                              <span className="text-slate-500 font-medium">Status</span>
                              <span className="text-emerald-700 font-bold text-right">Active · {lastSeen}</span>
                            </div>

                            {typeof dev.lat === 'number' && typeof dev.lng === 'number' && (
                              <a
                                href={`https://www.google.com/maps?q=${dev.lat},${dev.lng}`}
                                target="_blank"
                                rel="noreferrer"
                                className="w-full py-2 px-3 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 font-semibold text-center flex items-center justify-center gap-1.5 hover:bg-sky-100"
                              >
                                <MapPin className="w-3.5 h-3.5" /> Open in Google Maps
                              </a>
                            )}

                            {isCurrent && navigator.geolocation && (
                              <button
                                type="button"
                                disabled={locUpdating}
                                onClick={() => {
                                  setLocUpdating(true);
                                  navigator.geolocation.getCurrentPosition(
                                    (pos) => {
                                      const lat = pos.coords.latitude;
                                      const lng = pos.coords.longitude;
                                      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone?.replace(/_/g, ' ') || '';
                                      const locLabel = tz
                                        ? `${tz} (${lat.toFixed(4)}, ${lng.toFixed(4)})`
                                        : `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
                                      if (onUpdateCurrentDeviceLocation) {
                                        onUpdateCurrentDeviceLocation({ location: locLabel, timezone: tz, lat, lng });
                                      } else {
                                        onUpdateBiz((b) => ({
                                          ...b,
                                          deviceSessions: (b.deviceSessions || []).map((d) =>
                                            d.id === dev.id ? { ...d, location: locLabel, timezone: tz, lat, lng, updatedAt: Date.now() } : d
                                          ),
                                        }));
                                      }
                                      setLocUpdating(false);
                                      flashToast('Device GPS location updated!');
                                    },
                                    () => {
                                      setLocUpdating(false);
                                      flashToast('Location permission denied or unavailable.');
                                    },
                                    { enableHighAccuracy: true, timeout: 10000 }
                                  );
                                }}
                                className="w-full py-2 px-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold flex items-center justify-center gap-1.5 hover:bg-emerald-100 cursor-pointer disabled:opacity-60"
                              >
                                <MapPin className="w-3.5 h-3.5" />
                                {locUpdating ? 'Detecting GPS...' : 'Update Exact GPS Location'}
                              </button>
                            )}
                          </div>
                          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (onRemoveDeviceSession) {
                                  onRemoveDeviceSession(dev.id);
                                } else {
                                  onUpdateBiz((b) => ({
                                    ...b,
                                    deviceSessions: removeDeviceSessionList(b.deviceSessions, dev.id),
                                  }));
                                }
                                setSelectedDeviceId(null);
                                flashToast(`Removed device "${dev.label}" from active list.`);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Remove Device
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedDeviceId(null)}
                              className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                            >
                              Close
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          </div>
        );
      })()}

      {cloudSyncStatus?.state === 'warning' && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl px-4 py-3 text-xs font-medium flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Storage Warning:</strong>{' '}
            {cloudSyncStatus.message ||
              `Cloud workspace payload is approaching the 1 MiB Firestore limit (${Math.round((cloudSyncStatus.bytes || 0) / 1024)} KB / 1024 KB).`}
          </span>
          <span className="text-[11px] font-semibold">
            Tip: Export a backup or remove oversized inline images.
          </span>
        </div>
      )}

      {/* SYNCED USERS LIST CARD (MATCHING image_46b6ecfd.png) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Synced Users ({syncedUsers.length})
          </h3>
          <span className="text-[11px] text-slate-500">
            Use the 3-dot menu on any user to Manage Permissions, Attach License, or Remove User.
          </span>
        </div>

        {syncedUsers.length === 0 ? (
          <div className="border border-dashed border-slate-300 rounded-xl py-10 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-xs font-semibold text-slate-600">No Synced Users added yet.</div>
            <p className="text-[11px] text-slate-400">
              Click "+ Add User" to add users like Sale Counter, Biller, Salesman, or Manager.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {syncedUsers.map((user) => (
              <div
                key={user.id}
                className="border border-slate-200 rounded-xl px-4 py-3.5 flex items-center justify-between gap-3 hover:border-indigo-200 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{user.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold uppercase tracking-wide">
                        {user.roleName}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-mono-num font-semibold">
                        ID: {user.userId}
                      </span>
                      {user.licenseAttached && user.licenseAttached !== 'none' && (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase">
                          {user.licenseAttached} License
                        </span>
                      )}
                      {!user.active && (
                        <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                          Inactive
                        </span>
                      )}
                    </div>
                    {user.phone && (
                      <div className="text-xs text-slate-500 font-mono-num">{user.phone}</div>
                    )}
                    {user.email && (
                      <div className="text-xs text-emerald-700 font-semibold flex items-center gap-1.5">
                        <Mail className="w-3 h-3 shrink-0" />
                        <span>Google Login Ready: {user.email}</span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                        {user.firmMode === 'specific'
                          ? `Firms: ${(user.allowedFirmIds || [])
                              .map((fid) => firmsList.find((f) => f.id === fid)?.name || fid)
                              .join(', ') || 'None'}`
                          : 'All Firms'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                        {user.businessMode === 'specific'
                          ? `Business: ${(user.allowedBusinessUnits || []).join(', ') || 'None'}`
                          : 'All Business Units'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                        {user.godown || 'All Godowns'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3-DOT MENU MATCHING image_46b6ecfd.png */}
                {!isStaffCloudLinked && (
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setOpenMenuId((cur) => (cur === user.id ? '' : user.id))}
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>

                  {openMenuId === user.id && (
                    <div className="absolute right-0 top-full mt-1 w-60 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-30 text-xs">
                      <button
                        type="button"
                        onClick={() => openEditUserModal(user)}
                        className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-center gap-2.5 font-medium text-slate-800 cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5 text-slate-500" />
                        <span>Manage Permissions</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId('');
                          setAttachLicenseUser(user);
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-start gap-2.5 text-slate-800 cursor-pointer"
                      >
                        <Key className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
                        <div>
                          <div className="font-medium">Attach License</div>
                          <div className="text-[10px] text-slate-400">
                            {desktopRemaining} Desktop / {mobileRemaining} Mobile remaining
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId('');
                          onSwitchUserSession(user);
                          flashToast(`Logged in as ${user.name} (${user.roleName})`);
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-indigo-50 flex items-center gap-2.5 font-medium text-indigo-700 cursor-pointer"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>Test Login as User</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const scopeSummary = [
                            user.firmMode === 'specific'
                              ? `Firms: ${(user.allowedFirmIds || []).map((fid) => firmsList.find((f) => f.id === fid)?.name || fid).join(', ')}`
                              : 'Firms: All',
                            user.businessMode === 'specific'
                              ? `Business Units: ${(user.allowedBusinessUnits || []).join(', ')}`
                              : 'Business Units: All',
                          ].join(' | ');
                          navigator.clipboard?.writeText(
                            user.email
                              ? `Software Link: ${window.location.origin}\n1. Open link on mobile/PC & tap "Customer Login"\n2. Sign in with your Google Email: ${user.email}\nRole: ${user.roleName}\n${scopeSummary}\n(Fallback Counter ID: ${user.userId} | Password: ${user.password})`
                              : `URL: ${window.location.origin}\nUser ID: ${user.userId}\nPassword: ${user.password}\nRole: ${user.roleName}\n${scopeSummary}`
                          );
                          setOpenMenuId('');
                          flashToast(`Staff login instructions copied for "${user.name}"!`);
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-center gap-2.5 font-medium text-slate-700 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5 text-slate-500" />
                        <span>Copy Staff Login Instructions</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const updatedUser = { ...user, active: user.active === false };
                          onUpdateBiz((b) => ({
                            ...b,
                            syncedUsers: (b.syncedUsers || []).map((u) =>
                              u.id === user.id ? updatedUser : u
                            ),
                          }));
                          onSyncStaffUserToCloud?.(updatedUser);
                          setOpenMenuId('');
                          flashToast(
                            updatedUser.active
                              ? `Activated "${user.name}" & restored cloud access.`
                              : `Paused "${user.name}" & revoked cloud access.`
                          );
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-slate-50 flex items-center gap-2.5 font-medium text-slate-700 cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5 text-slate-500" />
                        <span>{user.active === false ? 'Activate Access' : 'Pause / Revoke Access'}</span>
                      </button>

                      <div className="border-t border-slate-100 my-1" />

                      <button
                        type="button"
                        onClick={() => {
                          onUpdateBiz((b) => ({
                            ...b,
                            syncedUsers: (b.syncedUsers || []).filter((u) => u.id !== user.id),
                          }));
                          onRemoveStaffUserFromCloud?.(user);
                          setOpenMenuId('');
                          flashToast(`Removed user "${user.name}".`);
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-rose-50 flex items-center gap-2.5 font-semibold text-rose-600 cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        <span>Remove User</span>
                      </button>
                    </div>
                  )}
                </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MULTI-PC DATA SYNC & BACKUP TOOLS CARD */}
      {!isStaffCloudLinked && (
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Multi-PC Sync File &amp; Complete Backup</h3>
            <p className="text-xs text-slate-500">
              Har change automatic browser workspace me save hota hai. Complete software data (.json) download ya Save As kar ke kisi bhi doosre PC par restore karein.
            </p>
          </div>
          {activeSessionUser && (
            <button
              type="button"
              onClick={() => onSwitchUserSession(null)}
              className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-lg cursor-pointer"
            >
              Switch Back to Admin
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onExportTransactionsCSV}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" /> Export Excel (CSV)
          </button>
          <button
            type="button"
            onClick={downloadSyncPackage}
            className="px-4 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Download Complete Backup (.json)
          </button>
          <button
            type="button"
            onClick={() => {
              void handleSaveAsBackup();
            }}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-4 h-4" /> Save As Complete File
          </button>
          <label className="px-4 py-2 bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-4 h-4" /> Restore Sync / Backup
            <input type="file" accept=".json" className="hidden" onChange={handleRestoreSyncFile} />
          </label>
          {onPullFromCloud && (
            <button
              type="button"
              disabled={manualSyncing}
              onClick={async () => {
                setManualSyncing(true);
                try {
                  await onPullFromCloud();
                  flashToast('Pulled & merged latest Cloud data!');
                } catch (e) {
                  flashToast(e instanceof Error ? e.message : 'Cloud pull failed.');
                } finally {
                  setManualSyncing(false);
                }
              }}
              className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              title="Download & merge latest entries from other PC/Mobile devices"
            >
              <RefreshCw className={`w-4 h-4 ${manualSyncing ? 'animate-spin' : ''}`} />
              <span>Pull Cloud Data</span>
            </button>
          )}
          {onForcePushToCloud && (
            <button
              type="button"
              disabled={manualSyncing}
              onClick={async () => {
                setManualSyncing(true);
                try {
                  await onForcePushToCloud();
                  flashToast('Merged & uploaded to Cloud!');
                } catch (e) {
                  flashToast(e instanceof Error ? e.message : 'Cloud upload failed.');
                } finally {
                  setManualSyncing(false);
                }
              }}
              className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              title="Merge & upload this device data to Cloud immediately"
            >
              <Cloud className="w-4 h-4" />
              <span>Push Now</span>
            </button>
          )}
          {onClearDemoData && (
            <button
              type="button"
              onClick={onClearDemoData}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" /> Clear Business Data
            </button>
          )}
        </div>
      </div>
      )}

      {/* GOOGLE DRIVE CLOUD BACKUP CARD */}
      {!isStaffCloudLinked && (
        <GoogleDriveBackupCard
          db={db}
          businessName={biz.name}
          onRestoreDatabase={onRestoreDatabase}
          onLocalDownload={triggerJsonDownload}
          onNotice={flashToast}
        />
      )}

      {/* SAVE AS COMPLETE BACKUP MODAL (FALLBACK FOR IFRAME / UNSUPPORTED PICKERS) */}
      {saveAsModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Save className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">Save As Complete Software Backup</h3>
              </div>
              <button
                type="button"
                onClick={() => setSaveAsModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                Complete database file name set karein (is me sab businesses, invoices, parties, stock aur users shamil hain):
              </p>
              <div>
                <label className="block font-bold text-slate-800 mb-1">File Name (.json)</label>
                <input
                  type="text"
                  value={saveAsFileName}
                  onChange={(e) => setSaveAsFileName(e.target.value)}
                  className="w-full px-3.5 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSaveAsModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-lg text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerJsonDownload(saveAsFileName);
                    setSaveAsModalOpen(false);
                    flashToast('Complete software backup (.json) saved!');
                  }}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Save / Download (.json)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          MODAL 1: ADD USER TO FIRM / MANAGE PERMISSIONS
          (MATCHING image_ee55a426.png & image_e55417ee.png)
         ========================================================= */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleSaveUser}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-slate-900">
                {editingUserId ? 'Manage Permissions & User' : 'Add User to Firm'}
              </h3>
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {userFormErr && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {userFormErr}
                </div>
              )}

              {/* Send OTP via */}
              <div className="space-y-1.5">
                <label className="block font-bold text-slate-800">Send OTP via</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setUOtpVia('sms')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                      uOtpVia === 'sms'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Phone className="w-3.5 h-3.5" /> SMS
                  </button>
                  <button
                    type="button"
                    onClick={() => setUOtpVia('email')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                      uOtpVia === 'email'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" /> Email
                  </button>
                </div>
              </div>

              {/* Phone Number */}
              <div>
                <label className="block font-bold text-slate-800 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={uPhone}
                  onChange={(e) => setUPhone(e.target.value)}
                  placeholder="Enter phone number"
                  className="w-full px-3.5 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[var(--app-primary)]"
                />
              </div>

              {/* Name (Optional) */}
              <div>
                <label className="block font-bold text-slate-800 mb-1">Name (Optional)</label>
                <input
                  type="text"
                  value={uName}
                  onChange={(e) => setUName(e.target.value)}
                  placeholder="Enter name"
                  className="w-full px-3.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[var(--app-primary)]"
                />
              </div>

              {/* Staff Google Login Email (Cross-Device Access) */}
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                <label className="block font-bold text-emerald-950">
                  Staff Google Login Email <span className="text-emerald-700 font-semibold">(Mobile / PC Direct Login)</span>
                </label>
                <input
                  type="email"
                  value={uEmail}
                  onChange={(e) => setUEmail(e.target.value)}
                  placeholder="staff.name@gmail.com"
                  className="w-full px-3.5 py-2 bg-white border border-emerald-300 rounded-lg focus:outline-none focus:border-emerald-600"
                />
                <p className="text-[11px] text-emerald-800 leading-relaxed">
                  Staff apni device par is Google Gmail se direct Customer Login par sign-in karega — Main ID wahan kholne ki zaroorat nahi. Uska apna naya Business/Firm nahi banega, aur uska sara kaam aapki Main ID me save hoga.
                </p>
              </div>

              {/* Other PC Login Credentials */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    PC Login User ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={uUserId}
                    onChange={(e) => setUUserId(e.target.value)}
                    placeholder="Auto from Phone/Email"
                    className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Login Password / PIN</label>
                  <div className="relative">
                    <input
                      type={uShowPass ? 'text' : 'password'}
                      value={uPassword}
                      onChange={(e) => setUPassword(e.target.value)}
                      placeholder="1234"
                      className="w-full px-3 py-1.5 pr-8 bg-white border border-slate-200 rounded-lg font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={() => setUShowPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {uShowPass ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Select User Role (2-column cards matching image_ee55a426 & image_e55417ee) */}
              <div className="space-y-2">
                <label className="block font-bold text-slate-800">Select User Role</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {BUILTIN_USER_ROLES.map((role) => {
                    const selected = uRoleId === role.id;
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => setURoleId(role.id)}
                        className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                          selected
                            ? 'border-[var(--app-primary)] bg-indigo-50/30 ring-1 ring-[var(--app-primary)]/30'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            selected ? 'border-[var(--app-primary)]' : 'border-slate-300'
                          }`}
                        >
                          {selected && <span className="w-2 h-2 rounded-full bg-[var(--app-primary)]" />}
                        </span>
                        {renderBuiltinRoleIcon(role.id)}
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          <span className="font-bold text-slate-900 leading-tight shrink-0 max-w-[95px]">
                            {role.name}
                          </span>
                          <span className="text-[11px] text-slate-500 leading-snug">
                            {role.desc}
                          </span>
                        </div>
                      </button>
                    );
                  })}

                  {/* Custom Roles from Manage Custom Roles */}
                  {customRoles.map((cr) => {
                    const selected = uRoleId === cr.id;
                    return (
                      <button
                        key={cr.id}
                        type="button"
                        onClick={() => setURoleId(cr.id)}
                        className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                          selected
                            ? 'border-[var(--app-primary)] bg-indigo-50/30 ring-1 ring-[var(--app-primary)]/30'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            selected ? 'border-[var(--app-primary)]' : 'border-slate-300'
                          }`}
                        >
                          {selected && <span className="w-2 h-2 rounded-full bg-[var(--app-primary)]" />}
                        </span>
                        <UserCog className="w-4 h-4 text-slate-700 shrink-0" />
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                          <span className="font-bold text-slate-900">{cr.name}</span>
                          <span className="text-[11px] text-slate-500">Custom Role</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Company / Firm / Business Unit Access Restrictions */}
              {allCompanies.length > 1 && (
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="font-bold text-slate-900">Company Access</div>
                  <div className="flex flex-wrap items-center gap-5">
                    <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                      <input
                        type="radio"
                        name="bizAccess"
                        checked={uBizMode === 'all'}
                        onChange={() => setUBizMode('all')}
                        className="accent-[var(--app-primary)] w-4 h-4 cursor-pointer"
                      />
                      <span>All Companies</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                      <input
                        type="radio"
                        name="bizAccess"
                        checked={uBizMode === 'specific'}
                        onChange={() => setUBizMode('specific')}
                        className="accent-[var(--app-primary)] w-4 h-4 cursor-pointer"
                      />
                      <span>Specific Companies Only</span>
                    </label>
                  </div>
                  {uBizMode === 'specific' && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {allCompanies.map((comp) => {
                        const picked = uSelectedBizIds.includes(comp.id);
                        return (
                          <label
                            key={comp.id}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                              picked
                                ? 'border-[var(--app-primary)] bg-indigo-50 text-[var(--app-primary)]'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={picked}
                              onChange={(e) =>
                                setUSelectedBizIds((prev) =>
                                  e.target.checked
                                    ? [...prev, comp.id]
                                    : prev.filter((x) => x !== comp.id)
                                )
                              }
                              className="accent-[var(--app-primary)]"
                            />
                            <span>{comp.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Firm / Branch Access */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="font-bold text-slate-900">Firm / Branch Access</div>
                <div className="flex flex-wrap items-center gap-5">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                    <input
                      type="radio"
                      name="firmAccess"
                      checked={uFirmMode === 'all'}
                      onChange={() => setUFirmMode('all')}
                      className="accent-[var(--app-primary)] w-4 h-4 cursor-pointer"
                    />
                    <span>All Firms</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                    <input
                      type="radio"
                      name="firmAccess"
                      checked={uFirmMode === 'specific'}
                      onChange={() => setUFirmMode('specific')}
                      className="accent-[var(--app-primary)] w-4 h-4 cursor-pointer"
                    />
                    <span>Specific Firms Only</span>
                  </label>
                </div>
                {uFirmMode === 'specific' && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {firmsList.map((f) => {
                      const picked = uSelectedFirmIds.includes(f.id);
                      return (
                        <label
                          key={f.id}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                            picked
                              ? 'border-[var(--app-primary)] bg-indigo-50 text-[var(--app-primary)]'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={picked}
                            onChange={(e) =>
                              setUSelectedFirmIds((prev) =>
                                e.target.checked
                                  ? [...prev, f.id]
                                  : prev.filter((x) => x !== f.id)
                              )
                            }
                            className="accent-[var(--app-primary)]"
                          />
                          <span>{f.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Business Unit Access */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="font-bold text-slate-900">Business Unit Access</div>
                <div className="flex flex-wrap items-center gap-5">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                    <input
                      type="radio"
                      name="businessUnitAccess"
                      checked={uBusinessMode === 'all'}
                      onChange={() => setUBusinessMode('all')}
                      className="accent-[var(--app-primary)] w-4 h-4 cursor-pointer"
                    />
                    <span>All Business Units</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                    <input
                      type="radio"
                      name="businessUnitAccess"
                      checked={uBusinessMode === 'specific'}
                      onChange={() => setUBusinessMode('specific')}
                      className="accent-[var(--app-primary)] w-4 h-4 cursor-pointer"
                    />
                    <span>Specific Business Units Only</span>
                  </label>
                </div>
                {uBusinessMode === 'specific' && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {ALL_BUSINESS_UNIT_TAGS.map((bu) => {
                      const picked = uSelectedBusinessUnits.includes(bu);
                      return (
                        <label
                          key={bu}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                            picked
                              ? 'border-[var(--app-primary)] bg-indigo-50 text-[var(--app-primary)]'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={picked}
                            onChange={(e) =>
                              setUSelectedBusinessUnits((prev) =>
                                e.target.checked
                                  ? [...prev, bu]
                                  : prev.filter((x) => x !== bu)
                              )
                            }
                            className="accent-[var(--app-primary)]"
                          />
                          <span>{bu}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Godown Access (matching image_e55417ee.png) */}
              <div className="pt-3 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <Warehouse className="w-4 h-4 text-slate-700" />
                  <span>Godown Access</span>
                </div>

                <div className="flex flex-wrap items-center gap-5">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                    <input
                      type="radio"
                      name="godownAccess"
                      checked={uGodownMode === 'all'}
                      onChange={() => setUGodownMode('all')}
                      className="accent-[var(--app-primary)] w-4 h-4 cursor-pointer"
                    />
                    <span>All Godowns</span>
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                    <input
                      type="radio"
                      name="godownAccess"
                      checked={uGodownMode === 'specific'}
                      onChange={() => setUGodownMode('specific')}
                      className="accent-[var(--app-primary)] w-4 h-4 cursor-pointer"
                    />
                    <span>Specific Godowns</span>
                  </label>

                  {editingUserId && (
                    <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700 ml-auto">
                      <input
                        type="checkbox"
                        checked={uActive}
                        onChange={(e) => setUActive(e.target.checked)}
                        className="accent-[var(--app-primary)] w-4 h-4 cursor-pointer"
                      />
                      <span>User Active</span>
                    </label>
                  )}
                </div>

                {uGodownMode === 'specific' && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {godownList.map((g) => {
                      const picked = uSelectedGodowns.includes(g);
                      return (
                        <label
                          key={g}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                            picked
                              ? 'border-[var(--app-primary)] bg-indigo-50 text-[var(--app-primary)]'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={picked}
                            onChange={(e) =>
                              setUSelectedGodowns((prev) =>
                                e.target.checked ? [...prev, g] : prev.filter((x) => x !== g)
                              )
                            }
                            className="accent-[var(--app-primary)]"
                          />
                          <span>{g}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 bg-white flex justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="px-4 py-2 text-xs font-bold border border-slate-200 rounded-lg bg-white hover:bg-slate-50 text-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-bold bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-lg cursor-pointer shadow-xs"
              >
                {editingUserId ? 'Save Changes' : 'Save User & Send OTP'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================
          MODAL 2: ATTACH LICENSE
         ========================================================= */}
      {attachLicenseUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Key className="w-4 h-4 text-[var(--app-primary)]" />
                <h3 className="text-sm font-bold text-slate-900">
                  Attach License — {attachLicenseUser.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAttachLicenseUser(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-500">
                Remaining devices: <strong>{desktopRemaining} Desktop</strong> &bull;{' '}
                <strong>{mobileRemaining} Mobile</strong>
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(['desktop', 'mobile', 'none'] as const).map((lic) => {
                  const cur = (attachLicenseUser.licenseAttached || 'none') === lic;
                  return (
                    <button
                      key={lic}
                      type="button"
                      onClick={() => {
                        onUpdateBiz((b) => ({
                          ...b,
                          syncedUsers: (b.syncedUsers || []).map((u) =>
                            u.id === attachLicenseUser.id ? { ...u, licenseAttached: lic } : u
                          ),
                        }));
                        setAttachLicenseUser(null);
                        flashToast(
                          lic === 'none'
                            ? `License detached from ${attachLicenseUser.name}.`
                            : `Attached ${lic.toUpperCase()} license to ${attachLicenseUser.name}.`
                        );
                      }}
                      className={`py-2.5 px-3 rounded-xl border font-bold capitalize cursor-pointer ${
                        cur
                          ? 'border-[var(--app-primary)] bg-indigo-50 text-[var(--app-primary)]'
                          : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      {lic === 'none' ? 'Detach' : lic}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          MODAL 3: MANAGE CUSTOM ROLES (NONE / ALLOWED / RESTRICTED)
         ========================================================= */}
      {rolesModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-slate-900">Manage Custom Roles</h3>
              <button
                type="button"
                onClick={() => setRolesModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Split Content */}
            <div className="flex-1 flex flex-col md:flex-row min-h-0">
              {/* Left Sidebar */}
              <div className="w-full md:w-64 border-b md:border-b-0 md:border-r border-slate-200 p-4 flex flex-col gap-3 shrink-0 bg-white">
                <button
                  type="button"
                  onClick={handleCreateNewRole}
                  className="w-full py-2.5 px-4 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white text-xs font-bold rounded-lg flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4" /> Create New Role
                </button>

                <div className="flex-1 overflow-y-auto space-y-1">
                  {customRoles.map((r) => {
                    const active = selectedRoleId === r.id;
                    return (
                      <div
                        key={r.id}
                        onClick={() => selectRoleForEdit(r)}
                        className={`px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                          active
                            ? 'bg-indigo-50 text-[var(--app-primary)] font-bold'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="truncate">{r.name}</span>
                        {customRoles.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCustomRole(r.id);
                            }}
                            title="Delete role"
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Editor Panel */}
              <div className="flex-1 flex flex-col min-h-0 bg-white">
                <div className="p-5 pb-3 border-b border-slate-100 space-y-4 shrink-0">
                  <div className="max-w-sm">
                    <label className="block text-xs font-bold text-slate-800 mb-1.5">
                      Role Name
                    </label>
                    <input
                      type="text"
                      value={roleDraft.name}
                      onChange={(e) => setRoleDraft((p) => ({ ...p, name: e.target.value }))}
                      placeholder="e.g. Senior Salesman"
                      className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[var(--app-primary)]"
                    />
                  </div>

                  {/* Tabs: Transactions | Navigation | Reports | Advanced */}
                  <div className="inline-flex bg-slate-100/80 p-1 rounded-xl gap-1 text-xs font-bold">
                    {(
                      [
                        ['transactions', 'Transactions'],
                        ['navigation', 'Navigation'],
                        ['reports', 'Reports'],
                        ['advanced', 'Advanced'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setRoleTab(id)}
                        className={`px-4 py-1.5 rounded-lg cursor-pointer transition-all ${
                          roleTab === id
                            ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-[var(--app-primary)]/30'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tab Body */}
                <div className="flex-1 overflow-y-auto p-5">
                  {/* TAB 1: TRANSACTIONS (None | Allowed | Restricted) */}
                  {roleTab === 'transactions' && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1 text-[11px]">
                        <div className="flex items-center gap-3 text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Shield className="w-3.5 h-3.5 text-[var(--app-primary)]" />
                            <strong>Allowed</strong> = Full access
                          </span>
                          <span>
                            <strong>Restricted</strong> = Limited / Own only
                          </span>
                          <span>
                            <strong>None</strong> = Hidden / Blocked
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const next: Record<string, CustomRoleTransactionPerm> = {};
                              TRANSACTION_TYPES.forEach((t) => {
                                next[t] = {
                                  view: 'Allowed',
                                  create: 'Allowed',
                                  edit: 'Allowed',
                                  delete: 'Allowed',
                                };
                              });
                              setRoleDraft((p) => ({ ...p, transactions: next }));
                            }}
                            className="px-2.5 py-1 rounded border border-slate-200 hover:bg-emerald-50 font-semibold text-emerald-700 cursor-pointer"
                          >
                            Set All: Allowed
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next: Record<string, CustomRoleTransactionPerm> = {};
                              TRANSACTION_TYPES.forEach((t) => {
                                next[t] = {
                                  view: 'Restricted',
                                  create: 'Restricted',
                                  edit: 'Restricted',
                                  delete: 'Restricted',
                                };
                              });
                              setRoleDraft((p) => ({ ...p, transactions: next }));
                            }}
                            className="px-2.5 py-1 rounded border border-slate-200 hover:bg-amber-50 font-semibold text-amber-700 cursor-pointer"
                          >
                            Set All: Restricted
                          </button>
                          <button
                            type="button"
                            onClick={() => setRoleDraft((p) => ({ ...p, transactions: {} }))}
                            className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600 cursor-pointer"
                          >
                            Reset All to None
                          </button>
                        </div>
                      </div>

                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-800">
                            <tr>
                              <th className="py-2.5 px-4 text-left font-bold">Transaction Type</th>
                              <th className="py-2.5 px-3 text-center font-bold w-36">View</th>
                              <th className="py-2.5 px-3 text-center font-bold w-36">Create</th>
                              <th className="py-2.5 px-3 text-center font-bold w-36">Edit</th>
                              <th className="py-2.5 px-3 text-center font-bold w-36">Delete</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {TRANSACTION_TYPES.map((txn) => {
                              const raw = roleDraft.transactions[txn];
                              const p: CustomRoleTransactionPerm = {
                                view: normalizePermLevel(raw?.view),
                                create: normalizePermLevel(raw?.create),
                                edit: normalizePermLevel(raw?.edit),
                                delete: normalizePermLevel(raw?.delete),
                              };
                              return (
                                <tr key={txn} className="hover:bg-slate-50/70">
                                  <td className="py-2.5 px-4 font-semibold text-slate-800">
                                    {txn}
                                  </td>
                                  {(['view', 'create', 'edit', 'delete'] as const).map((col) => {
                                    const val = p[col];
                                    return (
                                      <td key={col} className="py-2 px-2">
                                        <select
                                          value={val}
                                          onChange={(e) =>
                                            setTxnPerm(txn, col, e.target.value as RolePermLevel)
                                          }
                                          className={`w-full px-3 py-1.5 border rounded-lg text-xs cursor-pointer ${
                                            val === 'Allowed'
                                              ? 'border-emerald-300 bg-emerald-50/50 text-emerald-900 font-semibold'
                                              : val === 'Restricted'
                                                ? 'border-amber-300 bg-amber-50/60 text-amber-900 font-semibold'
                                                : 'border-slate-200 bg-white text-slate-600'
                                          }`}
                                        >
                                          <option value="None">None</option>
                                          <option value="Allowed">Allowed</option>
                                          <option value="Restricted">Restricted</option>
                                        </select>
                                      </td>
                                    );
                                  })}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: NAVIGATION */}
                  {roleTab === 'navigation' && (
                    <div className="space-y-3 text-xs">
                      <div className="flex justify-end gap-2 pb-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setRoleDraft((p) => ({
                              ...p,
                              navigation: NAVIGATION_GROUPS.flatMap((g) => g.items.map((i) => i.key)),
                            }))
                          }
                          className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 font-semibold text-indigo-700 cursor-pointer"
                        >
                          Select All Navigation
                        </button>
                        <button
                          type="button"
                          onClick={() => setRoleDraft((p) => ({ ...p, navigation: [] }))}
                          className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600 cursor-pointer"
                        >
                          Clear All
                        </button>
                      </div>

                      {NAVIGATION_GROUPS.map((group) => {
                        const groupAllChecked = group.items.every((i) =>
                          roleDraft.navigation.includes(i.key)
                        );
                        return (
                          <div
                            key={group.id}
                            className="border border-slate-200 rounded-xl p-4 space-y-3"
                          >
                            <label className="inline-flex items-center gap-2.5 font-bold text-slate-900 uppercase tracking-wide cursor-pointer">
                              <input
                                type="checkbox"
                                checked={groupAllChecked}
                                onChange={() => toggleNavGroup(group)}
                                className="w-4 h-4 rounded border-slate-300 accent-[var(--app-primary)] cursor-pointer"
                              />
                              <span>{group.label}</span>
                            </label>

                            {!(group.items.length === 1 && group.items[0].key.endsWith(':main')) && (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pl-6">
                                {group.items.map((item) => {
                                  const checked = roleDraft.navigation.includes(item.key);
                                  return (
                                    <label
                                      key={item.key}
                                      className="inline-flex items-center gap-2 text-slate-600 hover:text-slate-900 cursor-pointer"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleNavItem(item.key)}
                                        className="w-3.5 h-3.5 rounded border-slate-300 accent-[var(--app-primary)] cursor-pointer"
                                      />
                                      <span>{item.label}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* TAB 3: REPORTS */}
                  {roleTab === 'reports' && (
                    <div className="space-y-3 text-xs">
                      <div className="flex justify-end gap-2 pb-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setRoleDraft((p) => ({
                              ...p,
                              reports: REPORT_GROUPS.flatMap((g) => g.items),
                            }))
                          }
                          className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 font-semibold text-indigo-700 cursor-pointer"
                        >
                          Select All Reports
                        </button>
                        <button
                          type="button"
                          onClick={() => setRoleDraft((p) => ({ ...p, reports: [] }))}
                          className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600 cursor-pointer"
                        >
                          Clear All
                        </button>
                      </div>

                      {REPORT_GROUPS.map((group) => {
                        const groupAllChecked = group.items.every((i) =>
                          roleDraft.reports.includes(i)
                        );
                        return (
                          <div
                            key={group.id}
                            className="border border-slate-200 rounded-xl p-4 space-y-3"
                          >
                            <label className="inline-flex items-center gap-2.5 font-bold text-slate-900 uppercase tracking-wide cursor-pointer">
                              <input
                                type="checkbox"
                                checked={groupAllChecked}
                                onChange={() => toggleReportGroup(group)}
                                className="w-4 h-4 rounded border-slate-300 accent-[var(--app-primary)] cursor-pointer"
                              />
                              <span>{group.label}</span>
                            </label>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pl-6">
                              {group.items.map((item) => {
                                const checked = roleDraft.reports.includes(item);
                                return (
                                  <label
                                    key={item}
                                    className="inline-flex items-center gap-2 text-slate-600 hover:text-slate-900 cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleReportItem(item)}
                                      className="w-3.5 h-3.5 rounded border-slate-300 accent-[var(--app-primary)] cursor-pointer"
                                    />
                                    <span>{item}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* TAB 4: ADVANCED */}
                  {roleTab === 'advanced' && (
                    <div className="space-y-3 text-xs max-w-2xl">
                      {ADVANCED_PERMISSION_DEFS.map((def) => {
                        const enabled = Boolean(roleDraft.advanced[def.key]);
                        return (
                          <div
                            key={def.key}
                            className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-4"
                          >
                            <div>
                              <div className="font-bold text-slate-900">{def.label}</div>
                              <div className="text-[11px] text-slate-500 mt-0.5">{def.desc}</div>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={enabled}
                              onClick={() =>
                                setRoleDraft((p) => ({
                                  ...p,
                                  advanced: { ...p.advanced, [def.key]: !enabled },
                                }))
                              }
                              className={`w-10 h-5.5 rounded-full relative transition-colors shrink-0 cursor-pointer ${
                                enabled ? 'bg-[var(--app-primary)]' : 'bg-slate-300'
                              }`}
                            >
                              <span
                                className={`w-4 h-4 bg-white rounded-full shadow absolute top-0.5 transition-all ${
                                  enabled ? 'left-5' : 'left-0.5'
                                }`}
                              />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between shrink-0">
              <div className="text-xs font-semibold text-emerald-600 flex items-center gap-1.5">
                {roleSaveStatus && (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{roleSaveStatus}</span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setRolesModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-lg bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleSaveCustomRole}
                  className="px-5 py-2 bg-[var(--app-primary)] hover:bg-[var(--app-primary-hover)] text-white rounded-lg text-xs font-bold cursor-pointer shadow-xs"
                >
                  Save Custom Role
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
