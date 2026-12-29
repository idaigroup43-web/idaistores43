import React, { useMemo, useState } from 'react';
import { BusinessProfile } from '../types';
import { formatCurrency, todayStr } from '../data/store';

interface TrendChartProps {
  biz: BusinessProfile;
  fromDate: string;
  toDate: string;
  mode: 'line' | 'area' | 'bar';
}

export const TrendChart: React.FC<TrendChartProps> = ({ biz, fromDate, toDate, mode }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const { days, salesSeries, purchaseSeries, expenseSeries, maxValue } = useMemo(() => {
    let start = fromDate ? new Date(fromDate) : new Date(todayStr().slice(0, 8) + '01');
    let end = toDate ? new Date(toDate) : new Date();
    if (isNaN(start.getTime())) start = new Date();
    if (isNaN(end.getTime()) || end < start) end = start;

    const buckets: string[] = [];
    const cursor = new Date(start);
    while (cursor <= end && buckets.length < 31) {
      buckets.push(cursor.toISOString().split('T')[0]);
      cursor.setDate(cursor.getDate() + 1);
    }
    if (buckets.length === 0) buckets.push(todayStr());

    const sArr = buckets.map((dt) =>
      biz.invoices.filter((i) => i.type === 'sale' && i.date === dt).reduce((s, x) => s + x.grandTotal, 0)
    );
    const pArr = buckets.map((dt) =>
      biz.invoices.filter((i) => i.type === 'purchase' && i.date === dt).reduce((s, x) => s + x.grandTotal, 0)
    );
    const eArr = buckets.map((dt) =>
      biz.expenses.filter((x) => x.date === dt).reduce((s, x) => s + x.amount, 0)
    );

    const peak = Math.max(1000, ...sArr, ...pArr, ...eArr) * 1.15;
    return {
      days: buckets,
      salesSeries: sArr,
      purchaseSeries: pArr,
      expenseSeries: eArr,
      maxValue: peak,
    };
  }, [biz.invoices, biz.expenses, fromDate, toDate]);

  const width = 760;
  const height = 220;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const cw = width - padL - padR;
  const ch = height - padT - padB;

  const getX = (idx: number) =>
    padL + (days.length > 1 ? (idx / (days.length - 1)) * cw : cw / 2);
  const getY = (val: number) => padT + ch - (val / maxValue) * ch;

  const buildPath = (arr: number[]) => {
    if (arr.length === 0) return '';
    return arr
      .map((val, i) => {
        const x = getX(i);
        const y = getY(val);
        if (i === 0) return `M ${x} ${y}`;
        const prevX = getX(i - 1);
        const prevY = getY(arr[i - 1]);
        const midX = (prevX + x) / 2;
        return `C ${midX} ${prevY}, ${midX} ${y}, ${x} ${y}`;
      })
      .join(' ');
  };

  const buildAreaPath = (arr: number[]) => {
    if (arr.length === 0) return '';
    const line = buildPath(arr);
    const lastX = getX(arr.length - 1);
    const firstX = getX(0);
    return `${line} L ${lastX} ${padT + ch} L ${firstX} ${padT + ch} Z`;
  };

  const barWidth = Math.max(4, Math.min(10, cw / Math.max(days.length * 4, 1)));
  const labelStep = Math.max(1, Math.ceil(days.length / 9));

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-56 overflow-visible select-none">
        <defs>
          <linearGradient id="gradSales" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#059669" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#059669" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="gradPur" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0d9488" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#0d9488" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="gradExp" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#d97706" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#d97706" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
          const y = padT + ch * t;
          const labelVal = Math.round(maxValue * (1 - t));
          return (
            <g key={i}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono-num"
              >
                {labelVal.toLocaleString()}
              </text>
            </g>
          );
        })}

        {/* X Axis labels */}
        {days.map((dt, idx) => {
          if (idx % labelStep !== 0 && idx !== days.length - 1) return null;
          return (
            <text
              key={dt}
              x={getX(idx)}
              y={height - 6}
              textAnchor="middle"
              className="fill-slate-400 text-[10px] font-mono-num"
            >
              {dt.slice(5)}
            </text>
          );
        })}

        {/* Series */}
        {mode === 'bar' ? (
          days.map((dt, idx) => {
            const cx = getX(idx);
            const sy = getY(salesSeries[idx]);
            const py = getY(purchaseSeries[idx]);
            const ey = getY(expenseSeries[idx]);
            const base = padT + ch;
            return (
              <g key={dt}>
                <rect x={cx - barWidth * 1.6} y={sy} width={barWidth} height={Math.max(0, base - sy)} rx="2" fill="#059669" />
                <rect x={cx - barWidth * 0.5} y={py} width={barWidth} height={Math.max(0, base - py)} rx="2" fill="#0d9488" />
                <rect x={cx + barWidth * 0.6} y={ey} width={barWidth} height={Math.max(0, base - ey)} rx="2" fill="#d97706" />
              </g>
            );
          })
        ) : (
          <>
            {mode === 'area' && (
              <>
                <path d={buildAreaPath(salesSeries)} fill="url(#gradSales)" />
                <path d={buildAreaPath(purchaseSeries)} fill="url(#gradPur)" />
                <path d={buildAreaPath(expenseSeries)} fill="url(#gradExp)" />
              </>
            )}
            <path d={buildPath(salesSeries)} fill="none" stroke="#059669" strokeWidth="2.2" />
            <path d={buildPath(purchaseSeries)} fill="none" stroke="#0d9488" strokeWidth="2" />
            <path d={buildPath(expenseSeries)} fill="none" stroke="#d97706" strokeWidth="2" />
          </>
        )}

        {/* Hover targets */}
        {days.map((dt, idx) => {
          const x = getX(idx);
          const sliceW = Math.max(14, cw / Math.max(days.length, 1));
          return (
            <g key={`hit-${dt}`}>
              {hoverIdx === idx && (
                <>
                  <line x1={x} y1={padT} x2={x} y2={padT + ch} stroke="#94a3b8" strokeDasharray="3 3" />
                  <circle cx={x} cy={getY(salesSeries[idx])} r="4" fill="#059669" stroke="#fff" strokeWidth="1.5" />
                  <circle cx={x} cy={getY(purchaseSeries[idx])} r="4" fill="#0d9488" stroke="#fff" strokeWidth="1.5" />
                  <circle cx={x} cy={getY(expenseSeries[idx])} r="4" fill="#d97706" stroke="#fff" strokeWidth="1.5" />
                </>
              )}
              <rect
                x={x - sliceW / 2}
                y={padT}
                width={sliceW}
                height={ch}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            </g>
          );
        })}
      </svg>

      {hoverIdx !== null && days[hoverIdx] && (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
          <span className="font-semibold text-slate-700 font-mono-num">{days[hoverIdx]}</span>
          <div className="flex flex-wrap items-center gap-4 font-mono-num">
            <span className="text-emerald-700">Sales: {formatCurrency(biz.currency, salesSeries[hoverIdx])}</span>
            <span className="text-teal-700">Purchases: {formatCurrency(biz.currency, purchaseSeries[hoverIdx])}</span>
            <span className="text-amber-700">Expenses: {formatCurrency(biz.currency, expenseSeries[hoverIdx])}</span>
          </div>
        </div>
      )}
    </div>
  );
};
