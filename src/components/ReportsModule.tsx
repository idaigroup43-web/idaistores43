import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  FileText,
  Landmark,
  Layers,
  Package,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Users,
  Wallet,
} from 'lucide-react';
import { BusinessProfile, BusinessUnitTag, CustomRoleRecord, ReportTab } from '../types';
import { getBizFirms } from '../data/store';
import { isReportAllowedForRole } from '../utils/staffDeltaSync';
import {
  BusinessModuleSource,
  DatePreset,
  resolveDatePreset,
  SharedReportContext,
} from './reports/reportUtils';
import { AutoReportTableFilterLayer } from './reports/ReportColumnFilter';
import { GoogleSheetsUploadBar } from './GoogleSheetsUploadBar';
import { extractTablesFromElement } from '../services/googleWorkspaceService';
import {
  AllTransactionsPanel,
  BalanceSheetPanel,
  BillWiseProfitPanel,
  CashFlowPanel,
  DayBookPanel,
  JobWorkPanel,
  PosSalespersonPanel,
  ProfitAndLossPanel,
  SalePurchaseReportPanel,
} from './reports/TransactionReports';
import {
  AllPartiesPanel,
  PartyByItemPanel,
  PartyMonthlyBalancePanel,
  PartyStatementPanel,
  PartyWisePnlPanel,
  SalePurchaseByPartyPanel,
} from './reports/PartyReports';
import {
  TaxRateReportPanel,
  TaxReportPanel,
  VatReportPanel,
} from './reports/TaxStockReports';
import {
  ItemSalesAnalysisPanel,
  LowStockAlertPanel,
  SalePurchaseByCategoryPanel,
  StockDetailsPanel,
  StockSummaryByCategoryPanel,
  StockSummaryPanel,
} from './reports/InventoryReportsStock';
import {
  ItemCategoryPnlPanel,
  ItemLedgerPanel,
  ItemReportByPartyPanel,
  ItemSupplierAnalysisPanel,
  ItemWiseDiscountPanel,
  ItemWisePnlPanel,
  ItemWiseSalePurchasePanel,
} from './reports/InventoryReportsProfit';
import {
  BankStatementPanel,
  CleaningReportPanel,
  DiscountReportPanel,
  FinancialFlowPanel,
  UnifiedLedgerStatementPanel,
  VisaExpiryReportPanel,
} from './reports/BusinessStatusReports';
import {
  CustomReportBuilderPanel,
  ExpenseCategoryReportPanel,
  ExpenseItemReportPanel,
  ExpenseReportPanel,
  LoanReportPanel,
  SalePurchaseOrderItemPanel,
  SalePurchaseOrdersPanel,
  UserTransactionsPanel,
} from './reports/OtherReports';
import {
  AllBusinessSummaryPanel,
  TravelAgencyReportPanel,
} from './reports/BusinessModuleReports';

interface ReportMenuGroup {
  id: string;
  label: string;
  icon: React.ReactNode;
  items: { id: ReportTab; label: string }[];
}

const REPORT_GROUPS: ReportMenuGroup[] = [
  {
    id: 'txn',
    label: 'Transaction Reports',
    icon: <FileText className="w-3.5 h-3.5 text-indigo-600" />,
    items: [
      { id: 'sales', label: 'Sales Report' },
      { id: 'purchase', label: 'Purchase Report' },
      { id: 'daybook', label: 'Day Book' },
      { id: 'all_transactions', label: 'All Transactions' },
      { id: 'pnl', label: 'Profit and Loss Report' },
      { id: 'bill_wise_profit', label: 'Bill Wise Profit' },
      { id: 'cashflow', label: 'Cash Flow' },
      { id: 'balance_sheet', label: 'Balance Sheet' },
      { id: 'pos_salesperson', label: 'POS Salesperson Report' },
      { id: 'job_work', label: 'Job Work Report' },
    ],
  },
  {
    id: 'business_modules',
    label: 'Business Module Reports',
    icon: <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />,
    items: [
      { id: 'module_overview', label: 'All Business Summary & P&L' },
      { id: 'travel_report', label: 'Travel Agency Report' },
    ],
  },
  {
    id: 'party',
    label: 'Party Reports',
    icon: <Users className="w-3.5 h-3.5 text-indigo-600" />,
    items: [
      { id: 'party', label: 'Party Statement' },
      { id: 'all_parties', label: 'All Parties' },
      { id: 'party_monthly_balance', label: 'Party Monthly Balance' },
      { id: 'party_by_item', label: 'Party Report By Item' },
      { id: 'sale_purchase_by_party', label: 'Sale Purchase By Party' },
      { id: 'sale_purchase_by_party_group', label: 'Sale Purchase By Party Group' },
      { id: 'party_wise_pnl', label: 'Party Wise Profit and Loss' },
    ],
  },
  {
    id: 'tax',
    label: 'Tax Reports',
    icon: <Receipt className="w-3.5 h-3.5 text-indigo-600" />,
    items: [
      { id: 'tax_report', label: 'Tax Report' },
      { id: 'tax_rate', label: 'Tax Rate Report' },
      { id: 'sale_vat', label: 'Sale VAT Report' },
      { id: 'purchase_vat', label: 'Purchase VAT Report' },
    ],
  },
  {
    id: 'stock',
    label: 'Item/Inventory Reports',
    icon: <Package className="w-3.5 h-3.5 text-indigo-600" />,
    items: [
      { id: 'stock', label: 'Stock Summary' },
      { id: 'stock_detail', label: 'Stock Details' },
      { id: 'item_sales_analysis', label: 'Item Sales Analysis' },
      { id: 'low_stock_alert', label: 'Low Stock Alert' },
      { id: 'stock_summary_category', label: 'Stock Summary By Item Category' },
      { id: 'sale_purchase_by_category', label: 'Sale/Purchase Report By Item Category' },
      { id: 'item_wise_discount', label: 'Item Wise Discount' },
      { id: 'item_report_by_party', label: 'Item Report By Party' },
      { id: 'item_wise_pnl', label: 'Item Wise Profit And Loss' },
      { id: 'item_sale_purchase', label: 'Item-wise Sales & Purchase Report' },
      { id: 'item_category_pnl', label: 'Item Category Wise Profit And Loss' },
      { id: 'item_ledger', label: 'Item Ledger' },
      { id: 'item_supplier_analysis', label: 'Item Supplier Analysis' },
    ],
  },
  {
    id: 'business_status',
    label: 'Business Status',
    icon: <Briefcase className="w-3.5 h-3.5 text-indigo-600" />,
    items: [
      { id: 'financial_flow', label: 'Financial Flow Report' },
      { id: 'unified_ledger', label: 'Unified Ledger Statement' },
      { id: 'bank_statement', label: 'Bank Statement' },
      { id: 'discount_report', label: 'Discount Report' },
      { id: 'cleaning_report', label: 'Cleaning Report' },
      { id: 'visa_expiry_report', label: 'Visa Expiry Report' },
    ],
  },
  {
    id: 'expense_reports',
    label: 'Expense Reports',
    icon: <Wallet className="w-3.5 h-3.5 text-indigo-600" />,
    items: [
      { id: 'expense_report', label: 'Expense' },
      { id: 'expense_category_report', label: 'Expense Category Report' },
      { id: 'expense_item_report', label: 'Expense Item Report' },
    ],
  },
  {
    id: 'order_reports',
    label: 'Sale Order Reports',
    icon: <ShoppingBag className="w-3.5 h-3.5 text-indigo-600" />,
    items: [
      { id: 'sale_purchase_orders', label: 'Sale/Purchase Orders' },
      { id: 'sale_purchase_order_item', label: 'Sale/Purchase Order Item' },
    ],
  },
  {
    id: 'sync_reports',
    label: 'Sync & Share Reports',
    icon: <RefreshCw className="w-3.5 h-3.5 text-indigo-600" />,
    items: [{ id: 'user_transactions', label: 'User Transactions' }],
  },
  {
    id: 'loan_reports',
    label: 'Loan Reports',
    icon: <Landmark className="w-3.5 h-3.5 text-indigo-600" />,
    items: [{ id: 'loan_report', label: 'Loan Report' }],
  },
  {
    id: 'custom_reports',
    label: 'Custom Reports',
    icon: <Layers className="w-3.5 h-3.5 text-indigo-600" />,
    items: [{ id: 'custom_report_builder', label: 'Custom Report Builder' }],
  },
];

export const ReportsView: React.FC<{
  biz: BusinessProfile;
  activeTab: ReportTab;
  onChangeTab: (tab: ReportTab) => void;
  allowedReportLabels?: string[] | null;
  allowedRole?: CustomRoleRecord;
  allowedRoleId?: string;
  allowedBusinessUnits?: BusinessUnitTag[] | null;
}> = ({
  biz,
  activeTab,
  onChangeTab,
  allowedReportLabels,
  allowedRole,
  allowedRoleId,
  allowedBusinessUnits,
}) => {
  const reportContainerRef = useRef<HTMLDivElement>(null);
  const activeReportLabel = useMemo(() => {
    for (const grp of REPORT_GROUPS) {
      const hit = grp.items.find((it) => it.id === activeTab);
      if (hit) return hit.label;
    }
    return activeTab.replace(/_/g, ' ');
  }, [activeTab]);
  const firms = useMemo(() => getBizFirms(biz), [biz]);
  const godowns = useMemo(
    () => (biz.godowns && biz.godowns.length > 0 ? biz.godowns : ['Main Godown', 'Shop Counter']),
    [biz.godowns]
  );

  const visibleReportGroups = useMemo(() => {
    if (!allowedReportLabels && !allowedRole && !allowedRoleId) return REPORT_GROUPS;
    const allowedSet = allowedReportLabels
      ? new Set(allowedReportLabels.map((s) => s.toLowerCase()))
      : null;
    return REPORT_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((it) => {
        if (allowedSet) return allowedSet.has(it.label.toLowerCase());
        return isReportAllowedForRole(allowedRole, allowedRoleId, it.label);
      }),
    })).filter((g) => g.items.length > 0);
  }, [allowedReportLabels, allowedRole, allowedRoleId]);

  const firstAllowedTab = visibleReportGroups[0]?.items[0]?.id;
  const isActiveTabPermitted = useMemo(() => {
    if (!allowedReportLabels && !allowedRole && !allowedRoleId) return true;
    return visibleReportGroups.some((g) => g.items.some((it) => it.id === activeTab));
  }, [allowedReportLabels, allowedRole, allowedRoleId, visibleReportGroups, activeTab]);

  useEffect(() => {
    if (!isActiveTabPermitted && firstAllowedTab && firstAllowedTab !== activeTab) {
      onChangeTab(firstAllowedTab);
    }
  }, [isActiveTabPermitted, firstAllowedTab, activeTab, onChangeTab]);

  const [firmFilter, setFirmFilter] = useState<string>('all');
  const [godownFilter, setGodownFilter] = useState<string>('all');
  const [businessUnitFilter, setBusinessUnitFilter] = useState<'all' | BusinessModuleSource>(() =>
    allowedBusinessUnits && allowedBusinessUnits.length === 1
      ? (allowedBusinessUnits[0] as BusinessModuleSource)
      : 'all'
  );
  const initialRange = useMemo(() => resolveDatePreset('month'), []);
  const [datePreset, setDatePreset] = useState<DatePreset>('month');
  const [startDate, setStartDate] = useState<string>(initialRange.start);
  const [endDate, setEndDate] = useState<string>(initialRange.end);

  useEffect(() => {
    if (allowedBusinessUnits && allowedBusinessUnits.length > 0) {
      if (
        businessUnitFilter !== 'all' &&
        !allowedBusinessUnits.includes(businessUnitFilter as BusinessUnitTag)
      ) {
        setBusinessUnitFilter(allowedBusinessUnits[0] as BusinessModuleSource);
      } else if (allowedBusinessUnits.length === 1 && businessUnitFilter === 'all') {
        setBusinessUnitFilter(allowedBusinessUnits[0] as BusinessModuleSource);
      }
    }
  }, [allowedBusinessUnits, businessUnitFilter]);

  const onDatePresetChange = (val: DatePreset) => {
    setDatePreset(val);
    if (val !== 'custom') {
      const r = resolveDatePreset(val);
      setStartDate(r.start);
      setEndDate(r.end);
    }
  };

  const primaryGodown = godowns[0] || 'Main Godown';
  const matchesGodown = (g?: string) => {
    if (godownFilter === 'all') return true;
    const resolved = (g || '').trim() || primaryGodown;
    return resolved.toLowerCase() === godownFilter.toLowerCase();
  };

  const matchesBusinessUnit = (src: BusinessModuleSource) => {
    if (businessUnitFilter === 'all') return true;
    return src === businessUnitFilter;
  };

  const matchesDate = (isoDate: string) => {
    if (datePreset === 'all') return true;
    if (startDate && isoDate < startDate) return false;
    if (endDate && isoDate > endDate) return false;
    return true;
  };

  const bankNames = useMemo(
    () => new Set(biz.banks.map((b) => b.name.toLowerCase())),
    [biz.banks]
  );

  const ctx: SharedReportContext = {
    biz,
    firms,
    firmFilter,
    setFirmFilter,
    godowns,
    godownFilter,
    setGodownFilter,
    businessUnitFilter,
    setBusinessUnitFilter,
    matchesBusinessUnit,
    datePreset,
    onDatePresetChange,
    startDate,
    endDate,
    setStartDate,
    setEndDate,
    matchesGodown,
    matchesDate,
    bankNames,
    onNavigateTab: onChangeTab,
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 items-start">
      {/* Left Inner Reports Navigation Sidebar */}
      <aside className="w-full lg:w-[230px] shrink-0 bg-white border border-slate-200 rounded-xl overflow-hidden lg:sticky lg:top-4">
        <div className="px-4 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Reports</h3>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            View and analyze your business data
          </p>
        </div>

        {/* Mobile Quick Switcher */}
        <div className="p-3 border-b border-slate-100 lg:hidden">
          <select
            value={activeTab}
            onChange={(e) => onChangeTab(e.target.value as ReportTab)}
            className="w-full px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white"
          >
            {visibleReportGroups.map((g) => (
              <optgroup key={g.id} label={g.label}>
                {g.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        {/* Desktop Sidebar List */}
        <div className="hidden lg:block max-h-[calc(100vh-180px)] overflow-y-auto divide-y divide-slate-100">
          {visibleReportGroups.length === 0 ? (
            <div className="p-4 text-xs text-slate-400 text-center">
              No reports permitted for this role.
            </div>
          ) : (
            visibleReportGroups.map((grp) => (
              <div key={grp.id} className="py-1.5">
                <div className="px-3.5 py-2 flex items-center gap-2 text-xs font-bold text-slate-800 bg-slate-50/70">
                  {grp.icon}
                  <span>{grp.label}</span>
                </div>
                <div className="mt-0.5">
                  {grp.items.map((item) => {
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangeTab(item.id)}
                        className={`w-full text-left px-4 py-2 text-xs transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-indigo-50 text-indigo-700 font-semibold border-r-2 border-indigo-600'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Active Report Content */}
      <div className="flex-1 min-w-0 w-full">
        <GoogleSheetsUploadBar
          businessName={biz.name}
          reportTitle={activeReportLabel}
          getTables={() => extractTablesFromElement(reportContainerRef.current, activeReportLabel)}
        />
        <div ref={reportContainerRef}>
          <AutoReportTableFilterLayer activeKey={activeTab}>
          {activeTab === 'sales' && <SalePurchaseReportPanel ctx={ctx} kind="sale" />}
          {activeTab === 'purchase' && <SalePurchaseReportPanel ctx={ctx} kind="purchase" />}
          {activeTab === 'daybook' && <DayBookPanel ctx={ctx} />}
          {activeTab === 'all_transactions' && <AllTransactionsPanel ctx={ctx} />}
          {activeTab === 'pnl' && <ProfitAndLossPanel ctx={ctx} />}
          {activeTab === 'bill_wise_profit' && <BillWiseProfitPanel ctx={ctx} />}
          {activeTab === 'cashflow' && <CashFlowPanel ctx={ctx} />}
          {activeTab === 'balance_sheet' && <BalanceSheetPanel ctx={ctx} />}
          {activeTab === 'pos_salesperson' && <PosSalespersonPanel ctx={ctx} />}
          {activeTab === 'job_work' && <JobWorkPanel ctx={ctx} />}

          {activeTab === 'party' && <PartyStatementPanel ctx={ctx} />}
          {activeTab === 'all_parties' && <AllPartiesPanel ctx={ctx} />}
          {activeTab === 'party_monthly_balance' && <PartyMonthlyBalancePanel ctx={ctx} />}
          {activeTab === 'party_by_item' && <PartyByItemPanel ctx={ctx} />}
          {activeTab === 'sale_purchase_by_party' && <SalePurchaseByPartyPanel ctx={ctx} />}
          {activeTab === 'sale_purchase_by_party_group' && <SalePurchaseByPartyPanel ctx={ctx} byGroup />}
          {activeTab === 'party_wise_pnl' && <PartyWisePnlPanel ctx={ctx} />}

          {activeTab === 'tax_report' && <TaxReportPanel ctx={ctx} />}
          {activeTab === 'tax_rate' && <TaxRateReportPanel ctx={ctx} />}
          {activeTab === 'sale_vat' && <VatReportPanel ctx={ctx} kind="sale" />}
          {activeTab === 'purchase_vat' && <VatReportPanel ctx={ctx} kind="purchase" />}

          {activeTab === 'stock' && <StockSummaryPanel ctx={ctx} />}
          {activeTab === 'stock_detail' && <StockDetailsPanel ctx={ctx} />}
          {activeTab === 'item_sales_analysis' && <ItemSalesAnalysisPanel ctx={ctx} />}
          {activeTab === 'low_stock_alert' && <LowStockAlertPanel ctx={ctx} />}
          {activeTab === 'stock_summary_category' && <StockSummaryByCategoryPanel ctx={ctx} />}
          {activeTab === 'sale_purchase_by_category' && <SalePurchaseByCategoryPanel ctx={ctx} />}
          {activeTab === 'item_wise_discount' && <ItemWiseDiscountPanel ctx={ctx} />}
          {activeTab === 'item_report_by_party' && <ItemReportByPartyPanel ctx={ctx} />}
          {activeTab === 'item_wise_pnl' && <ItemWisePnlPanel ctx={ctx} />}
          {activeTab === 'item_sale_purchase' && <ItemWiseSalePurchasePanel ctx={ctx} />}
          {activeTab === 'item_category_pnl' && <ItemCategoryPnlPanel ctx={ctx} />}
          {activeTab === 'item_ledger' && <ItemLedgerPanel ctx={ctx} />}
          {activeTab === 'item_supplier_analysis' && <ItemSupplierAnalysisPanel ctx={ctx} />}

          {activeTab === 'financial_flow' && <FinancialFlowPanel ctx={ctx} />}
          {activeTab === 'unified_ledger' && <UnifiedLedgerStatementPanel ctx={ctx} />}
          {activeTab === 'bank_statement' && <BankStatementPanel ctx={ctx} />}
          {activeTab === 'discount_report' && <DiscountReportPanel ctx={ctx} />}
          {activeTab === 'cleaning_report' && <CleaningReportPanel ctx={ctx} />}
          {activeTab === 'visa_expiry_report' && <VisaExpiryReportPanel ctx={ctx} />}

          {activeTab === 'expense_report' && <ExpenseReportPanel ctx={ctx} />}
          {activeTab === 'expense_category_report' && <ExpenseCategoryReportPanel ctx={ctx} />}
          {activeTab === 'expense_item_report' && <ExpenseItemReportPanel ctx={ctx} />}

          {activeTab === 'sale_purchase_orders' && <SalePurchaseOrdersPanel ctx={ctx} />}
          {activeTab === 'sale_purchase_order_item' && <SalePurchaseOrderItemPanel ctx={ctx} />}

          {activeTab === 'user_transactions' && <UserTransactionsPanel ctx={ctx} />}
          {activeTab === 'loan_report' && <LoanReportPanel ctx={ctx} />}
          {activeTab === 'custom_report_builder' && <CustomReportBuilderPanel ctx={ctx} />}

          {activeTab === 'module_overview' && <AllBusinessSummaryPanel ctx={ctx} />}
          {activeTab === 'travel_report' && <TravelAgencyReportPanel ctx={ctx} />}
        </AutoReportTableFilterLayer>
        </div>
      </div>
    </div>
  );
};
