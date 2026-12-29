import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  ChevronRight,
  Clock,
  Landmark,
  Layers,
  LayoutGrid,
  Package,
  Plane,
  Receipt,
  Repeat,
  ShoppingCart,
  TrendingUp,
  Users,
} from 'lucide-react';
import { BusinessProfile, NavSection, ReportTab } from '../types';
import { formatCurrency, offsetDaysStr, todayStr } from '../data/store';
import { TrendChart } from './TrendChart';
import { getBizAppSettings } from './SettingsModule';

interface DashboardViewProps {
  biz: BusinessProfile;
  onNavigate: (sec: NavSection) => void;
  onOpenReport: (tab: ReportTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ biz, onNavigate, onOpenReport }) => {
  const [fromDate, setFromDate] = useState(todayStr().slice(0, 8) + '01');
  const [toDate, setToDate] = useState(todayStr());
  const [datePreset, setDatePreset] = useState<'today' | 'month' | '30d' | 'all'>('month');
  const [chartMode, setChartMode] = useState<'line' | 'area' | 'bar'>('area');
  const [watchlistTab, setWatchlistTab] = useState<'stock' | 'expiry'>('stock');

  const applyPreset = (preset: 'today' | 'month' | '30d' | 'all') => {
    setDatePreset(preset);
    const today = todayStr();
    if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
    } else if (preset === 'month') {
      setFromDate(today.slice(0, 8) + '01');
      setToDate(today);
    } else if (preset === '30d') {
      setFromDate(offsetDaysStr(-30));
      setToDate(today);
    } else {
      setFromDate('2020-01-01');
      setToDate(today);
    }
  };

  const sales = biz.invoices.filter((i) => i.type === 'sale');
  const purchases = biz.invoices.filter((i) => i.type === 'purchase');
  const totalSales = sales.reduce((a, b) => a + b.grandTotal, 0);
  const totalPurchases = purchases.reduce((a, b) => a + b.grandTotal, 0);
  const totalExpenses = biz.expenses.reduce((a, b) => a + b.amount, 0);

  const receivable = biz.parties
    .filter((p) => (p.type === 'customer' || p.type === 'both') && p.balance > 0)
    .reduce((a, b) => a + b.balance, 0);
  const payable =
    biz.parties
      .filter((p) => p.type === 'supplier' && p.balance > 0)
      .reduce((a, b) => a + b.balance, 0) +
    biz.parties
      .filter((p) => p.type === 'both' && p.balance < 0)
      .reduce((a, b) => a + Math.abs(b.balance), 0);

  const stockValue = biz.items.reduce(
    (a, it) => a + (it.type === 'product' ? it.stock * it.buyPrice : 0),
    0
  );
  const totalBankBalance = biz.banks.reduce((a, b) => a + b.balance, 0);
  const lowStockItems = biz.items.filter((it) => it.type === 'product' && it.stock <= it.minStock);

  const expiryLimit = offsetDaysStr(30);
  const expiringItems = biz.items.filter((it) => it.expiry && it.expiry <= expiryLimit);

  const recentInvoices = useMemo(
    () => [...biz.invoices].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6),
    [biz.invoices]
  );

  const genSettings = getBizAppSettings(biz).general;
  const quickReports: { label: string; tab?: ReportTab; icon: React.ReactNode }[] = [
    { label: 'All Business P&L', tab: 'module_overview', icon: <Layers className="w-3.5 h-3.5 text-emerald-700" /> },
    { label: 'Profit & Loss', tab: 'pnl', icon: <BarChart3 className="w-3.5 h-3.5 text-emerald-700" /> },
    { label: 'Sales Report', tab: 'sales', icon: <TrendingUp className="w-3.5 h-3.5 text-emerald-700" /> },
    { label: 'Purchase Report', tab: 'purchase', icon: <ShoppingCart className="w-3.5 h-3.5 text-teal-700" /> },
    ...(genSettings.travelButton
      ? [{ label: 'Travel Report', tab: 'travel_report' as ReportTab, icon: <Plane className="w-3.5 h-3.5 text-sky-700" /> }]
      : []),
    { label: 'Day Book', tab: 'daybook', icon: <BookOpen className="w-3.5 h-3.5 text-slate-600" /> },
    { label: 'Stock Summary', tab: 'stock', icon: <Package className="w-3.5 h-3.5 text-emerald-700" /> },
    { label: 'Party Statement', tab: 'party', icon: <Users className="w-3.5 h-3.5 text-slate-600" /> },
    { label: 'Cash Flow', tab: 'cashflow', icon: <Repeat className="w-3.5 h-3.5 text-teal-700" /> },
    { label: 'All Reports', icon: <LayoutGrid className="w-3.5 h-3.5 text-emerald-700" /> },
  ];

  return (
    <div className="space-y-5">
      {/* Executive Period & Shortcut Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[var(--app-border)] rounded-xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-0.5 rounded-lg">
            {(
              [
                ['today', 'Today'],
                ['month', 'This Month'],
                ['30d', '30 Days'],
                ['all', 'All Time'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                  datePreset === key
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 bg-white font-mono-num"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 bg-white font-mono-num"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            POS Terminal
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            Invoices
          </button>
          <button
            type="button"
            onClick={() => onNavigate('items')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            Inventory
          </button>
          <button
            type="button"
            onClick={() => onNavigate('delivery_company')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            COD Delivery
          </button>
        </div>
      </div>

      {/* Unified 4-Column Architectural KPI Matrix */}
      <div className="bg-white border border-[var(--app-border)] rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--app-border)] overflow-hidden">
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="text-left p-4 hover:bg-[var(--app-surface-muted)] transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Gross Sales Revenue</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition-transform" />
          </div>
          <div className="mt-2 text-xl font-bold text-slate-900 font-mono-num truncate">
            {formatCurrency(biz.currency, totalSales)}
          </div>
          <div className="mt-1.5 text-xs font-semibold text-emerald-700 font-mono-num">
            {sales.length} invoices recorded
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('purchase')}
          className="text-left p-4 hover:bg-[var(--app-surface-muted)] transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Procurement</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-transform" />
          </div>
          <div className="mt-2 text-xl font-bold text-slate-900 font-mono-num truncate">
            {formatCurrency(biz.currency, totalPurchases)}
          </div>
          <div className="mt-1.5 text-xs font-semibold text-teal-700 font-mono-num">
            {purchases.length} purchase bills
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('expenses')}
          className="text-left p-4 hover:bg-[var(--app-surface-muted)] transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Operating Expenses</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-700 group-hover:translate-x-0.5 transition-transform" />
          </div>
          <div className="mt-2 text-xl font-bold text-slate-900 font-mono-num truncate">
            {formatCurrency(biz.currency, totalExpenses)}
          </div>
          <div className="mt-1.5 text-xs font-semibold text-amber-700 font-mono-num">
            {biz.expenses.length} expense entries
          </div>
        </button>

        <div className="p-4 flex flex-col justify-between gap-2">
          <button
            type="button"
            onClick={() => onNavigate('parties')}
            className="flex items-center justify-between text-left hover:bg-slate-50 rounded-md px-1.5 py-0.5 -mx-1.5 cursor-pointer"
          >
            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
              <span>Receivable</span>
            </div>
            <span className="text-sm font-bold text-emerald-700 font-mono-num">
              {formatCurrency(biz.currency, receivable)}
            </span>
          </button>
          <div className="border-t border-slate-100" />
          <button
            type="button"
            onClick={() => onNavigate('parties')}
            className="flex items-center justify-between text-left hover:bg-slate-50 rounded-md px-1.5 py-0.5 -mx-1.5 cursor-pointer"
          >
            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
              <ArrowUpRight className="w-3.5 h-3.5 text-rose-600" />
              <span>Payable</span>
            </div>
            <span className="text-sm font-bold text-rose-700 font-mono-num">
              {formatCurrency(biz.currency, payable)}
            </span>
          </button>
        </div>
      </div>

      {/* Main 12-Column Asymmetric Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left 8 Columns: Analytics + Recent Activity */}
        <div className="xl:col-span-8 space-y-5 min-w-0">
          {/* Analytics Chart Panel */}
          <div className="bg-white border border-[var(--app-border)] rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Revenue, Procurement &amp; Expense Trend
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Daily cashflow activity across selected period
                </p>
              </div>
              <div className="flex items-center gap-4">
                <div className="hidden sm:flex items-center gap-4 text-xs text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" /> Sales
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 inline-block" /> Purchases
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" /> Expenses
                  </span>
                </div>
                <div className="inline-flex bg-slate-100 p-0.5 rounded-lg">
                  {(['area', 'line', 'bar'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setChartMode(m)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md capitalize cursor-pointer ${
                        chartMode === m
                          ? 'bg-white text-emerald-800 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <TrendChart biz={biz} fromDate={fromDate} toDate={toDate} mode={chartMode} />
          </div>

          {/* Recent Ledger Activity Table */}
          <div className="bg-white border border-[var(--app-border)] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--app-border)] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Transactions</h3>
                <p className="text-xs text-slate-500">Latest sales invoices and purchase bills</p>
              </div>
              <button
                type="button"
                onClick={() => onOpenReport('all_transactions')}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>View all ledger</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentInvoices.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No invoices recorded yet. Create your first sale or purchase from the top bar.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[var(--app-surface-muted)] border-b border-[var(--app-border)] text-slate-500">
                      <th className="py-2.5 px-4 text-left font-semibold">Invoice #</th>
                      <th className="py-2.5 px-4 text-left font-semibold">Date</th>
                      <th className="py-2.5 px-4 text-left font-semibold">Party</th>
                      <th className="py-2.5 px-4 text-left font-semibold">Type</th>
                      <th className="py-2.5 px-4 text-left font-semibold">Payment</th>
                      <th className="py-2.5 px-4 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentInvoices.map((inv) => (
                      <tr
                        key={inv.id}
                        onClick={() => onNavigate(inv.type === 'sale' ? 'sales' : 'purchase')}
                        className="hover:bg-[var(--app-surface-muted)] cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono-num font-semibold text-slate-900">
                          {inv.invNo}
                        </td>
                        <td className="py-2.5 px-4 font-mono-num text-slate-500">{inv.date}</td>
                        <td className="py-2.5 px-4 font-medium text-slate-800 truncate max-w-[180px]">
                          {inv.partyName || 'Cash Sale'}
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`text-[11px] font-semibold ${
                              inv.type === 'sale' ? 'text-emerald-700' : 'text-teal-700'
                            }`}
                          >
                            {inv.type === 'sale' ? 'Sale' : 'Purchase'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 capitalize">
                          {inv.deliveryPaymentMode === 'COD' ? 'COD' : inv.payMode}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-bold text-slate-900">
                          {formatCurrency(biz.currency, inv.grandTotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right 4 Columns: Treasury, Watchlist & Reports */}
        <div className="xl:col-span-4 space-y-5 min-w-0">
          {/* Treasury & Inventory Position */}
          <div className="bg-white border border-[var(--app-border)] rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-xs text-slate-900">
                <Landmark className="w-4 h-4 text-emerald-700" />
                <span>Treasury &amp; Stock Position</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('bank')}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('bank')}
                className="text-left p-3 rounded-lg bg-[var(--app-surface-muted)] border border-[var(--app-border)] hover:border-emerald-300 cursor-pointer"
              >
                <div className="text-[11px] font-medium text-slate-500">Bank Liquidity</div>
                <div className="mt-1 text-sm font-bold text-slate-900 font-mono-num truncate">
                  {formatCurrency(biz.currency, totalBankBalance)}
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('items')}
                className="text-left p-3 rounded-lg bg-[var(--app-surface-muted)] border border-[var(--app-border)] hover:border-emerald-300 cursor-pointer"
              >
                <div className="text-[11px] font-medium text-slate-500">
                  Stock ({biz.items.length})
                </div>
                <div className="mt-1 text-sm font-bold text-slate-900 font-mono-num truncate">
                  {formatCurrency(biz.currency, stockValue)}
                </div>
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {biz.banks.length === 0 ? (
                <div className="py-3 text-center text-xs text-slate-400">No bank accounts added</div>
              ) : (
                biz.banks.map((bk) => (
                  <div key={bk.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 truncate">{bk.name}</span>
                    <span
                      className={`text-xs font-bold font-mono-num shrink-0 ${
                        bk.balance >= 0 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {bk.balance < 0 ? '-' : ''}
                      {formatCurrency(biz.currency, Math.abs(bk.balance))}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Unified Stock & Expiry Watchlist */}
          <div className="bg-white border border-[var(--app-border)] rounded-xl p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="inline-flex bg-slate-100 p-0.5 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setWatchlistTab('stock')}
                  className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1.5 cursor-pointer ${
                    watchlistTab === 'stock'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  <span>Low Stock ({lowStockItems.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWatchlistTab('expiry')}
                  className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1.5 cursor-pointer ${
                    watchlistTab === 'expiry'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 text-rose-600" />
                  <span>Expiring ({expiringItems.length})</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('items')}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer shrink-0"
              >
                View all
              </button>
            </div>

            {watchlistTab === 'stock' ? (
              lowStockItems.length === 0 ? (
                <p className="text-xs text-slate-400 py-5 text-center">All stock levels are healthy.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {lowStockItems.slice(0, 5).map((item) => (
                    <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 truncate">{item.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          {item.stock} {item.unit} left · min {item.minStock}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          item.stock <= 0 ? 'text-rose-600' : 'text-amber-700'
                        }`}
                      >
                        {item.stock <= 0 ? 'Out' : 'Low'}
                      </span>
                    </div>
                  ))}
                </div>
              )
            ) : expiringItems.length === 0 ? (
              <p className="text-xs text-slate-400 py-5 text-center">No expiring or expired items.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {expiringItems.slice(0, 5).map((item) => {
                  const isExpired = item.expiry < todayStr();
                  return (
                    <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 truncate">{item.name}</div>
                        <div className="text-[11px] text-rose-600 font-mono-num">
                          Exp: {item.expiry}
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-rose-600 shrink-0">
                        {isExpired ? 'Expired' : 'Soon'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Executive Reports Directory */}
          <div className="bg-white border border-[var(--app-border)] rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 font-bold text-xs text-slate-900">
                <Receipt className="w-4 h-4 text-emerald-700" />
                <span>Executive Reports</span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {quickReports.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => (q.tab ? onOpenReport(q.tab) : onNavigate('report'))}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200/80 hover:border-emerald-300 hover:bg-emerald-50/50 text-xs font-semibold text-slate-700 hover:text-emerald-900 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {q.icon}
                    <span className="truncate">{q.label}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
