import React, { useMemo, useState } from 'react';
import {
  formatCurrency,
  matchesFirmFilter,
} from '../../data/store';
import {
  downloadReportCSV,
  getInvoiceBusinessSource,
  KpiTile,
  ReportFilterShell,
  ReportHeaderBar,
  SharedReportContext,
} from './reportUtils';

/* 18. TAX REPORT */
export const TaxReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const [subTab, setSubTab] = useState<'summary' | 'party'>('summary');

  const invs = useMemo(
    () =>
      biz.invoices.filter(
        (i) =>
          i.status !== 'Cancelled' &&
          matchesFirmFilter(i, firmFilter, firms) &&
          ctx.matchesGodown(i.godown) &&
          ctx.matchesDate(i.date) &&
          ctx.matchesBusinessUnit(getInvoiceBusinessSource(i, biz))
      ),
    [biz, firmFilter, firms, ctx]
  );

  const taxSummary = useMemo(() => {
    let taxableSales = 0;
    let outputVat = 0;
    let taxablePurchases = 0;
    let inputVat = 0;
    const byParty: Record<string, { name: string; taxableSale: number; outputVat: number; taxablePur: number; inputVat: number }> = {};

    for (const inv of invs) {
      const taxAmt = Number(inv.tax || inv.invoiceTaxAmt || 0);
      const taxableVal = Math.max(0, inv.grandTotal - taxAmt);
      const pName = inv.partyName || 'Cash Sale';
      if (!byParty[pName]) {
        byParty[pName] = { name: pName, taxableSale: 0, outputVat: 0, taxablePur: 0, inputVat: 0 };
      }
      if (inv.type === 'sale') {
        taxableSales += taxableVal;
        outputVat += taxAmt;
        byParty[pName].taxableSale += taxableVal;
        byParty[pName].outputVat += taxAmt;
      } else {
        taxablePurchases += taxableVal;
        inputVat += taxAmt;
        byParty[pName].taxablePur += taxableVal;
        byParty[pName].inputVat += taxAmt;
      }
    }

    return {
      taxableSales,
      outputVat,
      taxablePurchases,
      inputVat,
      netVat: outputVat - inputVat,
      partyRows: Object.values(byParty).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }, [invs]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Tax Report"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Tax_Report',
            ['Description', 'Amount'],
            [
              ['Total Taxable Sales', taxSummary.taxableSales.toFixed(2)],
              ['Output VAT (on Sales)', taxSummary.outputVat.toFixed(2)],
              ['Total Taxable Purchases', taxSummary.taxablePurchases.toFixed(2)],
              ['Input VAT (on Purchases)', taxSummary.inputVat.toFixed(2)],
              ['Net VAT Payable', taxSummary.netVat.toFixed(2)],
            ]
          )
        }
      />

      <ReportFilterShell
        firms={firms}
        firmFilter={firmFilter}
        onFirmChange={setFirmFilter}
        godowns={godowns}
        godownFilter={godownFilter}
        onGodownChange={setGodownFilter}
        businessUnitFilter={ctx.businessUnitFilter}
        onBusinessUnitChange={ctx.setBusinessUnitFilter}
        datePreset={ctx.datePreset}
        onDatePresetChange={ctx.onDatePresetChange}
        startDate={ctx.startDate}
        endDate={ctx.endDate}
        onStartDateChange={(v) => {
          ctx.setStartDate(v);
          ctx.onDatePresetChange('custom');
        }}
        onEndDateChange={(v) => {
          ctx.setEndDate(v);
          ctx.onDatePresetChange('custom');
        }}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiTile
          label="Output VAT (Sales)"
          value={formatCurrency(biz.currency, taxSummary.outputVat)}
          tone="emerald"
          sub={`Total Sales: ${formatCurrency(biz.currency, taxSummary.taxableSales + taxSummary.outputVat)}`}
        />
        <KpiTile
          label="Input VAT (Purchases)"
          value={formatCurrency(biz.currency, taxSummary.inputVat)}
          tone="blue"
          sub={`Total Purchases: ${formatCurrency(biz.currency, taxSummary.taxablePurchases + taxSummary.inputVat)}`}
        />
        <KpiTile
          label="Net VAT Payable"
          value={formatCurrency(biz.currency, taxSummary.netVat)}
          tone="rose"
          sub="Output VAT - Input VAT"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-800">VAT Tax Details</span>
          <div className="inline-flex p-1 bg-slate-100 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setSubTab('summary')}
              className={`px-3 py-1 rounded font-semibold cursor-pointer ${subTab === 'summary' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Summary
            </button>
            <button
              type="button"
              onClick={() => setSubTab('party')}
              className={`px-3 py-1 rounded font-semibold cursor-pointer ${subTab === 'party' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
            >
              Party-wise Tax
            </button>
          </div>
        </div>

        {subTab === 'summary' ? (
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-4 text-left">Description</th>
                <th className="py-2.5 px-4 text-right">Amount ({biz.currency})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr><td className="py-3 px-4 font-semibold">Total Taxable Sales</td><td className="py-3 px-4 text-right font-mono-num">{taxSummary.taxableSales.toFixed(2)}</td></tr>
              <tr><td className="py-3 px-4 font-semibold">Output VAT (on Sales)</td><td className="py-3 px-4 text-right font-mono-num text-emerald-700 font-semibold">{taxSummary.outputVat.toFixed(2)}</td></tr>
              <tr><td className="py-3 px-4 font-semibold">Total Taxable Purchases</td><td className="py-3 px-4 text-right font-mono-num">{taxSummary.taxablePurchases.toFixed(2)}</td></tr>
              <tr><td className="py-3 px-4 font-semibold">Input VAT (on Purchases)</td><td className="py-3 px-4 text-right font-mono-num text-blue-700 font-semibold">{taxSummary.inputVat.toFixed(2)}</td></tr>
              <tr className="bg-slate-50 font-bold"><td className="py-3 px-4">Net VAT Payable</td><td className="py-3 px-4 text-right font-mono-num text-rose-700">{taxSummary.netVat.toFixed(2)}</td></tr>
            </tbody>
          </table>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                  <th className="py-2.5 px-4">Party</th>
                  <th className="py-2.5 px-4 text-right">Taxable Sales</th>
                  <th className="py-2.5 px-4 text-right">Output VAT</th>
                  <th className="py-2.5 px-4 text-right">Taxable Purchases</th>
                  <th className="py-2.5 px-4 text-right">Input VAT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {taxSummary.partyRows.map((p) => (
                  <tr key={p.name} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium">{p.name}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, p.taxableSale)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700">{formatCurrency(biz.currency, p.outputVat)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, p.taxablePur)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-blue-700">{formatCurrency(biz.currency, p.inputVat)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

/* 19. TAX RATE REPORT */
export const TaxRateReportPanel: React.FC<{ ctx: SharedReportContext }> = ({ ctx }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;

  const rateRows = useMemo(() => {
    const map: Record<string, { rate: number; taxableSale: number; outputTax: number; taxablePur: number; inputTax: number }> = {};

    for (const inv of biz.invoices) {
      if (inv.status === 'Cancelled' || !matchesFirmFilter(inv, firmFilter, firms)) continue;
      if (!ctx.matchesGodown(inv.godown) || !ctx.matchesDate(inv.date)) continue;
      if (!ctx.matchesBusinessUnit(getInvoiceBusinessSource(inv, biz))) continue;

      const taxAmt = Number(inv.tax || inv.invoiceTaxAmt || 0);
      const taxable = Math.max(0, inv.grandTotal - taxAmt);
      const rate = Number(inv.invoiceTaxRate || (taxable > 0 && taxAmt > 0 ? Math.round((taxAmt / taxable) * 1000) / 10 : 0));
      const key = String(rate);
      if (!map[key]) {
        map[key] = { rate, taxableSale: 0, outputTax: 0, taxablePur: 0, inputTax: 0 };
      }
      if (inv.type === 'sale') {
        map[key].taxableSale += taxable;
        map[key].outputTax += taxAmt;
      } else {
        map[key].taxablePur += taxable;
        map[key].inputTax += taxAmt;
      }
    }

    return Object.values(map).sort((a, b) => a.rate - b.rate);
  }, [biz, firmFilter, firms, ctx]);

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title="Tax Rate Report"
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            'Tax_Rate_Report',
            ['Tax Rate %', 'Taxable Sale', 'Output Tax', 'Taxable Purchase', 'Input Tax', 'Net Tax'],
            rateRows.map((r) => [`${r.rate}%`, r.taxableSale.toFixed(2), r.outputTax.toFixed(2), r.taxablePur.toFixed(2), r.inputTax.toFixed(2), (r.outputTax - r.inputTax).toFixed(2)])
          )
        }
      />

      <ReportFilterShell
        firms={firms}
        firmFilter={firmFilter}
        onFirmChange={setFirmFilter}
        godowns={godowns}
        godownFilter={godownFilter}
        onGodownChange={setGodownFilter}
        businessUnitFilter={ctx.businessUnitFilter}
        onBusinessUnitChange={ctx.setBusinessUnitFilter}
        datePreset={ctx.datePreset}
        onDatePresetChange={ctx.onDatePresetChange}
        startDate={ctx.startDate}
        endDate={ctx.endDate}
        onStartDateChange={(v) => {
          ctx.setStartDate(v);
          ctx.onDatePresetChange('custom');
        }}
        onEndDateChange={(v) => {
          ctx.setEndDate(v);
          ctx.onDatePresetChange('custom');
        }}
      />

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">Tax Breakdown by Rate</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-4">Tax Rate (%)</th>
                <th className="py-2.5 px-4 text-right">Taxable Sale</th>
                <th className="py-2.5 px-4 text-right">Output Tax</th>
                <th className="py-2.5 px-4 text-right">Taxable Purchase</th>
                <th className="py-2.5 px-4 text-right">Input Tax</th>
                <th className="py-2.5 px-4 text-right">Net Tax</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rateRows.length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-slate-400">No invoices found for selected period.</td></tr>
              ) : (
                rateRows.map((r) => (
                  <tr key={r.rate} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono-num font-bold text-slate-900">{r.rate}%</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, r.taxableSale)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 font-semibold">{formatCurrency(biz.currency, r.outputTax)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatCurrency(biz.currency, r.taxablePur)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-blue-700 font-semibold">{formatCurrency(biz.currency, r.inputTax)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-bold">{formatCurrency(biz.currency, r.outputTax - r.inputTax)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* 20 & 21. SALE VAT REPORT / PURCHASE VAT REPORT */
export const VatReportPanel: React.FC<{
  ctx: SharedReportContext;
  kind: 'sale' | 'purchase';
}> = ({ ctx, kind }) => {
  const { biz, firms, firmFilter, setFirmFilter, godowns, godownFilter, setGodownFilter } = ctx;
  const partyTaxMap = useMemo(() => new Map(biz.parties.map((p) => [p.id, p.gstNumber || '-'])), [biz.parties]);

  const vatInvoices = useMemo(() => {
    return biz.invoices
      .filter((inv) => {
        if (inv.type !== kind || inv.status === 'Cancelled') return false;
        if (!matchesFirmFilter(inv, firmFilter, firms)) return false;
        if (!ctx.matchesGodown(inv.godown) || !ctx.matchesDate(inv.date)) return false;
        if (!ctx.matchesBusinessUnit(getInvoiceBusinessSource(inv, biz))) return false;
        const taxAmt = Number(inv.tax || inv.invoiceTaxAmt || 0);
        return taxAmt > 0;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [biz, kind, firmFilter, firms, ctx]);

  const totalValue = vatInvoices.reduce((s, i) => s + i.grandTotal, 0);
  const totalVat = vatInvoices.reduce((s, i) => s + (Number(i.tax || i.invoiceTaxAmt || 0)), 0);
  const taxableValue = Math.max(0, totalValue - totalVat);
  const isSale = kind === 'sale';

  return (
    <div className="space-y-4">
      <ReportHeaderBar
        title={isSale ? 'Sale VAT Report' : 'Purchase VAT Report'}
        badge={ctx.businessUnitFilter === 'all' ? 'All Business' : ctx.businessUnitFilter}
        onExportXLSX={() =>
          downloadReportCSV(
            isSale ? 'Sale_VAT_Report' : 'Purchase_VAT_Report',
            ['Date', 'Invoice #', 'Business Unit', isSale ? 'Party' : 'Supplier', 'Tax ID', 'Invoice Value', 'Taxable Value', 'VAT Amount'],
            vatInvoices.map((inv) => {
              const vat = Number(inv.tax || inv.invoiceTaxAmt || 0);
              return [inv.date, inv.invNo, getInvoiceBusinessSource(inv, biz), inv.partyName, partyTaxMap.get(inv.partyId) || '-', inv.grandTotal.toFixed(2), (inv.grandTotal - vat).toFixed(2), vat.toFixed(2)];
            })
          )
        }
      />

      <ReportFilterShell
        firms={firms}
        firmFilter={firmFilter}
        onFirmChange={setFirmFilter}
        godowns={godowns}
        godownFilter={godownFilter}
        onGodownChange={setGodownFilter}
        businessUnitFilter={ctx.businessUnitFilter}
        onBusinessUnitChange={ctx.setBusinessUnitFilter}
        datePreset={ctx.datePreset}
        onDatePresetChange={ctx.onDatePresetChange}
        startDate={ctx.startDate}
        endDate={ctx.endDate}
        onStartDateChange={(v) => {
          ctx.setStartDate(v);
          ctx.onDatePresetChange('custom');
        }}
        onEndDateChange={(v) => {
          ctx.setEndDate(v);
          ctx.onDatePresetChange('custom');
        }}
      />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KpiTile label="Total Invoices" value={vatInvoices.length} />
        <KpiTile label="Total Invoice Value" value={formatCurrency(biz.currency, totalValue)} tone="blue" />
        <KpiTile label="Taxable Value" value={formatCurrency(biz.currency, taxableValue)} tone="emerald" />
        <KpiTile label={isSale ? 'Total VAT' : 'Total VAT (Input)'} value={formatCurrency(biz.currency, totalVat)} tone="indigo" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-800">
          {isSale ? 'Sale VAT Invoices' : 'Purchase VAT Invoices'}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Invoice #</th>
                <th className="py-2.5 px-3">Business Unit</th>
                <th className="py-2.5 px-3">{isSale ? 'Party' : 'Supplier'}</th>
                <th className="py-2.5 px-3">Tax ID</th>
                <th className="py-2.5 px-3 text-right">Invoice Value</th>
                <th className="py-2.5 px-3 text-right">Taxable Value</th>
                <th className="py-2.5 px-3 text-right">VAT Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vatInvoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No VAT invoices found for the selected period
                  </td>
                </tr>
              ) : (
                vatInvoices.map((inv) => {
                  const vat = Number(inv.tax || inv.invoiceTaxAmt || 0);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">{inv.date}</td>
                      <td className="py-2.5 px-3 font-mono-num font-semibold">{inv.invNo}</td>
                      <td className="py-2.5 px-3 text-[11px] font-medium text-indigo-700">{getInvoiceBusinessSource(inv, biz)}</td>
                      <td className="py-2.5 px-3">{inv.partyName}</td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">{partyTaxMap.get(inv.partyId) || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, inv.grandTotal)}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num">{formatCurrency(biz.currency, inv.grandTotal - vat)}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-indigo-700">{formatCurrency(biz.currency, vat)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
