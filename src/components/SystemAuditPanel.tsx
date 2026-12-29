import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Play,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { BusinessProfile, NavSection } from '../types';
import { formatCurrency } from '../data/store';
import {
  auditLiveBusinessData,
  runEngineSelfTests,
  SelfTestResult,
} from '../utils/systemAudit';
import { WhatsAppLinkCard } from './WhatsAppLinkCard';

interface SystemAuditPanelProps {
  biz: BusinessProfile;
  onNavigate?: (sec: NavSection) => void;
  onOpenTestSandbox?: () => void;
}

const TEST_CHECKLIST: {
  step: string;
  title: string;
  desc: string;
  target: NavSection;
  buttonLabel: string;
}[] = [
  {
    step: '01',
    title: 'Sale Invoice, Stock & Delete Lock',
    desc: 'Create a 1-item Sale Invoice -> check Item stock drops -> try deleting item (locked) -> link Payment In -> verify invoice is locked.',
    target: 'sales',
    buttonLabel: 'Open Sales',
  },
  {
    step: '02',
    title: 'Delivery 500g Slab + 1% COD + 4% Tax',
    desc: 'Add Courier with 0-500g rate, 1% COD fee, 2% Sales + 2% Income tax -> create 0.325 KG COD invoice -> verify slab & net payable.',
    target: 'delivery_company',
    buttonLabel: 'Open Delivery',
  },
  {
    step: '03',
    title: 'Returned Parcel Deduction & COD Ledger',
    desc: 'Mark a COD invoice as Returned -> check Delivery Company Ledger & COD Account deduct return charge automatically.',
    target: 'cod_account',
    buttonLabel: 'Open COD Account',
  },
  {
    step: '04',
    title: 'Travel Package, Multi-Currency & Portal Commission',
    desc: 'Enable Travel in Settings -> create By-Bus / By-Air package with OMR/PKR -> issue Quick Ticket from Portal & verify balance + commission.',
    target: 'travel',
    buttonLabel: 'Open Travel',
  },
  {
    step: '05',
    title: 'Reports, P&L, Party Statement & Balance Sheet',
    desc: 'Open Reports -> check Daybook, P&L, Stock Detail & Party Statement match your Sale/Purchase/Expense totals.',
    target: 'report',
    buttonLabel: 'Open Reports',
  },
  {
    step: '06',
    title: 'WhatsApp QR Connect & PDF Bill Send',
    desc: 'Scan QR below (or in Invoice Preview) -> open any Sale Invoice -> click "WhatsApp PDF" -> send direct PDF or Download + Open WhatsApp.',
    target: 'sales',
    buttonLabel: 'Test Invoice PDF',
  },
];

export const SystemAuditPanel: React.FC<SystemAuditPanelProps> = ({
  biz,
  onNavigate,
  onOpenTestSandbox,
}) => {
  const [running, setRunning] = useState(false);
  const [testResults, setTestResults] = useState<SelfTestResult[] | null>(null);
  const [lastRunAt, setLastRunAt] = useState('');
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  const liveAudit = useMemo(() => auditLiveBusinessData(biz), [biz]);

  const handleRunSelfTests = async () => {
    setRunning(true);
    try {
      const res = await runEngineSelfTests();
      setTestResults(res);
      setLastRunAt(new Date().toLocaleTimeString());
    } finally {
      setRunning(false);
    }
  };

  const passCount = testResults ? testResults.filter((r) => r.status === 'pass').length : 0;
  const failCount = testResults ? testResults.filter((r) => r.status === 'fail').length : 0;

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-700" />
            <h2 className="text-base font-bold text-slate-900">
              System Health, Report Audit &amp; 1-Click Self-Test
            </h2>
          </div>
          <p className="text-xs text-slate-500 max-w-2xl">
            Verify calculations, reports, delivery 500g/COD tax rules, invoice locks, multi-currency
            conversion, and live WhatsApp PDF server health without altering your real business data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onOpenTestSandbox && (
            <button
              type="button"
              onClick={onOpenTestSandbox}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FlaskConical className="w-3.5 h-3.5 text-emerald-700" />
              <span>Open Test Sandbox Company</span>
            </button>
          )}
          <button
            type="button"
            disabled={running}
            onClick={handleRunSelfTests}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {running ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>{running ? 'Running Checks...' : 'Run All System Self-Tests'}</span>
          </button>
        </div>
      </div>

      {/* Live Business Snapshot Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-slate-500 font-medium">Cash &amp; Bank Total</div>
          <div className="text-lg font-bold text-slate-900 font-mono-num mt-1">
            {formatCurrency(biz.currency, liveAudit.snapshot.banksTotal)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 font-mono-num">
            {liveAudit.snapshot.invoicesCount} invoices · {liveAudit.snapshot.paymentsCount} payments
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-slate-500 font-medium">Customer Receivable</div>
          <div className="text-lg font-bold text-emerald-700 font-mono-num mt-1">
            {formatCurrency(biz.currency, liveAudit.snapshot.receivableTotal)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 font-mono-num">
            {liveAudit.snapshot.partiesCount} parties registered
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-slate-500 font-medium">Supplier Payable</div>
          <div className="text-lg font-bold text-rose-600 font-mono-num mt-1">
            {formatCurrency(biz.currency, liveAudit.snapshot.payableTotal)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 font-mono-num">
            {liveAudit.snapshot.itemsCount} items in catalog
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-slate-500 font-medium">COD Courier Balance</div>
          <div className="text-lg font-bold text-slate-900 font-mono-num mt-1">
            {formatCurrency(biz.currency, liveAudit.snapshot.codNetDue)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 font-mono-num">
            {liveAudit.snapshot.deliveryCompaniesCount} delivery companies
          </div>
        </div>
      </div>

      {/* 1. Automated Engine Self-Test Results */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Automated Engine Self-Tests (Isolated In-Memory Verification)
            </h3>
          </div>
          {testResults && (
            <div className="flex items-center gap-3 text-xs font-mono-num">
              <span className="text-emerald-700 font-bold">{passCount} Passed</span>
              {failCount > 0 && <span className="text-rose-600 font-bold">{failCount} Failed</span>}
              <span className="text-slate-400">Checked at {lastRunAt}</span>
            </div>
          )}
        </div>

        {!testResults ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Click <strong>Run All System Self-Tests</strong> above to test GST math, 500g delivery
            slabs, 1% COD + 4% taxes, returned parcel deduction, locks, travel currency/commission,
            and WhatsApp backend connectivity.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                  <th className="py-2.5 px-4 text-left font-semibold">Module</th>
                  <th className="py-2.5 px-4 text-left font-semibold">Verification Check</th>
                  <th className="py-2.5 px-4 text-left font-semibold">Expected vs Actual</th>
                  <th className="py-2.5 px-4 text-right font-semibold">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {testResults.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-semibold text-slate-700 whitespace-nowrap">
                      {row.category}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-bold text-slate-900">{row.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{row.detail}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-[11px] text-slate-700">
                      {row.expectedVsActual}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {row.status === 'pass' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[11px]">
                          <CheckCircle2 className="w-3.5 h-3.5" /> PASS
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px]">
                          <XCircle className="w-3.5 h-3.5" /> FAIL
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 2. Live Active Business Integrity Audit */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Live Data Integrity Audit — {biz.name}
            </h3>
            <p className="text-[11px] text-slate-500">
              Real-time verification across your active invoices, godowns, COD ledgers, and cash/bank balances
            </p>
          </div>
          <div className="text-xs font-mono-num font-semibold text-slate-600">
            {liveAudit.okCount}/{liveAudit.totalChecks} OK
            {liveAudit.warnCount > 0 ? ` · ${liveAudit.warnCount} Attention` : ''}
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {liveAudit.checks.map((chk) => (
            <div key={chk.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs">
              <div className="space-y-1">
                <div className="font-bold text-slate-900 flex items-center gap-2">
                  {chk.status === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                  <span>{chk.area}</span>
                </div>
                <div className="text-slate-600 pl-6">{chk.summary}</div>
                {chk.details.length > 0 && (
                  <ul className="pl-10 list-disc space-y-0.5 text-[11px] text-amber-800 font-mono-num">
                    {chk.details.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                )}
              </div>
              <span
                className={`self-start px-2 py-0.5 rounded text-[11px] font-bold shrink-0 ${
                  chk.status === 'ok'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {chk.status === 'ok' ? 'Verified OK' : 'Review'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Live WhatsApp QR Connection Check */}
      <WhatsAppLinkCard bizId={biz.id} />

      {/* 4. Interactive 6-Step Manual Verification Checklist */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">
            6-Step Easy Manual Testing Guide
          </h3>
          <p className="text-[11px] text-slate-500">
            Follow these steps in your Test Sandbox Company to verify every workflow screen by screen
          </p>
        </div>
        <div className="divide-y divide-slate-100">
          {TEST_CHECKLIST.map((item) => {
            const done = Boolean(checkedSteps[item.step]);
            return (
              <div
                key={item.step}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <label className="flex items-start gap-3 flex-1 min-w-[260px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={done}
                    onChange={(e) =>
                      setCheckedSteps((prev) => ({ ...prev, [item.step]: e.target.checked }))
                    }
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-emerald-600 cursor-pointer"
                  />
                  <div>
                    <div
                      className={`font-bold ${
                        done ? 'line-through text-slate-400' : 'text-slate-900'
                      }`}
                    >
                      <span className="font-mono-num text-emerald-700 mr-1.5">{item.step}.</span>
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                  </div>
                </label>

                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate(item.target)}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{item.buttonLabel}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
