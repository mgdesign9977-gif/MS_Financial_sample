import React, { useState } from 'react';
import {
  TimeSeriesPoint,
  DimensionMetric,
  MatrixCell,
  CountryTrendSeries,
  KpiSummary,
  formatCurrency,
  formatNumber,
} from '../utils/analytics';

const CHART_PALETTE = [
  '#2563EB', // blue-600
  '#0D9488', // teal-600
  '#D97706', // amber-600
  '#4F46E5', // indigo-600
  '#E11D48', // rose-600
  '#0284C7', // sky-600
];

/* 1. Monthly Sales, COGS & Profit Combo Chart */
export const SalesProfitTimeChart: React.FC<{
  data: TimeSeriesPoint[];
  selectedMonthKey: string;
  onSelectMonth: (monthKey: string) => void;
}> = ({ data, selectedMonthKey, onSelectMonth }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-72 flex items-center justify-center text-xs text-slate-500">
        No monthly records match the active filters.
      </div>
    );
  }

  const width = 820;
  const height = 270;
  const pad = { top: 20, right: 20, bottom: 42, left: 64 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.sales, d.cogs, d.profit))
  );
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxVal * t);

  const slotW = plotW / data.length;
  const barW = Math.max(6, Math.min(20, slotW * 0.34));

  const yPos = (val: number) =>
    pad.top + plotH - (Math.max(0, val) / maxVal) * plotH;

  const profitLinePoints = data
    .map((d, i) => {
      const cx = pad.left + i * slotW + slotW / 2;
      const cy = yPos(d.profit);
      return `${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(' ');

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
            Net Sales
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" />
            COGS
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-emerald-600" />
            Net Profit
          </span>
        </div>
        {selectedMonthKey !== 'ALL' && (
          <button
            type="button"
            onClick={() => onSelectMonth('ALL')}
            className="text-xs font-medium text-blue-600 hover:text-blue-800"
          >
            Clear month selection
          </button>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[540px]"
          role="img"
          aria-label="Monthly Net Sales, COGS, and Net Profit chart"
        >
          {/* Horizontal grid lines & Y axis labels */}
          {yTicks.map((tick, idx) => {
            const y = yPos(tick);
            return (
              <g key={idx}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray={idx === 0 ? undefined : '3 3'}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[11px] font-mono-nums"
                >
                  {formatCurrency(tick, true)}
                </text>
              </g>
            );
          })}

          {/* Bars */}
          {data.map((d, i) => {
            const cx = pad.left + i * slotW + slotW / 2;
            const salesH = plotH - (yPos(d.sales) - pad.top);
            const cogsH = plotH - (yPos(d.cogs) - pad.top);
            const isSelected =
              selectedMonthKey === 'ALL' || selectedMonthKey === d.monthKey;
            const isHovered = hoveredIdx === i;

            return (
              <g
                key={d.monthKey}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() =>
                  onSelectMonth(
                    selectedMonthKey === d.monthKey ? 'ALL' : d.monthKey
                  )
                }
              >
                {/* Invisible hit target */}
                <rect
                  x={pad.left + i * slotW}
                  y={pad.top}
                  width={slotW}
                  height={plotH}
                  fill={isHovered ? 'rgba(37, 99, 235, 0.04)' : 'transparent'}
                />
                {/* Sales bar */}
                <rect
                  x={cx - barW - 1}
                  y={yPos(d.sales)}
                  width={barW}
                  height={Math.max(1, salesH)}
                  rx={2}
                  fill={isSelected ? '#2563EB' : '#CBD5E1'}
                />
                {/* COGS bar */}
                <rect
                  x={cx + 1}
                  y={yPos(d.cogs)}
                  width={barW}
                  height={Math.max(1, cogsH)}
                  rx={2}
                  fill={isSelected ? '#CBD5E1' : '#E2E8F0'}
                />
                {/* X axis label */}
                <text
                  x={cx}
                  y={height - 14}
                  textAnchor="middle"
                  className={`text-[10.5px] ${
                    selectedMonthKey === d.monthKey
                      ? 'fill-blue-700 font-semibold'
                      : 'fill-slate-500'
                  }`}
                >
                  {d.monthLabel}
                </text>
              </g>
            );
          })}

          {/* Profit Trend Line */}
          {data.length > 1 && (
            <polyline
              fill="none"
              stroke="#16A34A"
              strokeWidth="2.25"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={profitLinePoints}
              className="pointer-events-none"
            />
          )}

          {/* Profit Dots */}
          {data.map((d, i) => {
            const cx = pad.left + i * slotW + slotW / 2;
            const cy = yPos(d.profit);
            return (
              <circle
                key={`dot-${d.monthKey}`}
                cx={cx}
                cy={cy}
                r={hoveredIdx === i ? 4.5 : 3}
                fill="#16A34A"
                stroke="#FFFFFF"
                strokeWidth="1.5"
                className="pointer-events-none"
              />
            );
          })}
        </svg>
      </div>

      {hovered && (
        <div className="mt-2 px-3 py-2 bg-slate-900 text-white rounded-lg text-xs flex flex-wrap items-center justify-between gap-4 tabular-nums">
          <span className="font-semibold">{hovered.monthLabel}</span>
          <div className="flex flex-wrap items-center gap-4">
            <span>Net Sales: {formatCurrency(hovered.sales)}</span>
            <span>COGS: {formatCurrency(hovered.cogs)}</span>
            <span className="text-emerald-300">
              Profit: {formatCurrency(hovered.profit)} ({hovered.marginPct.toFixed(1)}%)
            </span>
            <span>Units: {formatNumber(hovered.units)}</span>
          </div>
        </div>
      )}
    </div>
  );
};

/* 2. Segment Horizontal Bar Chart */
export const SegmentBreakdownChart: React.FC<{
  data: DimensionMetric[];
  selectedSegment: string;
  onSelectSegment: (segment: string) => void;
}> = ({ data, selectedSegment, onSelectSegment }) => {
  const maxSales = Math.max(1, ...data.map((d) => d.sales));

  if (data.length === 0) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">
        No segments match current filters.
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {data.map((item) => {
        const salesWidth = (item.sales / maxSales) * 100;
        const profitWidth = Math.max(0, (item.profit / maxSales) * 100);
        const isActive =
          selectedSegment === 'ALL' || selectedSegment === item.name;

        return (
          <button
            key={item.name}
            type="button"
            onClick={() =>
              onSelectSegment(selectedSegment === item.name ? 'ALL' : item.name)
            }
            className={`w-full text-left group rounded-lg p-2 -mx-2 transition-colors hover:bg-slate-50 ${
              isActive ? 'opacity-100' : 'opacity-45'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2 text-xs mb-1.5">
              <span className="font-medium text-slate-800 truncate">
                {item.name}
              </span>
              <span className="text-slate-600 tabular-nums shrink-0">
                {formatCurrency(item.sales, true)}{' '}
                <span className="text-slate-400">·</span>{' '}
                <span
                  className={
                    item.marginPct >= 0 ? 'text-emerald-700' : 'text-red-600'
                  }
                >
                  {item.marginPct.toFixed(1)}% margin
                </span>
              </span>
            </div>
            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden relative">
              <div
                className="h-full bg-blue-600 rounded-full transition-all duration-300"
                style={{ width: `${salesWidth}%` }}
              />
              <div
                className="h-full bg-emerald-500 rounded-full absolute top-0 left-0 transition-all duration-300"
                style={{ width: `${profitWidth}%` }}
              />
            </div>
          </button>
        );
      })}
      <div className="pt-2 flex items-center gap-4 text-[11px] text-slate-500 border-t border-slate-100">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
          Net Sales
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
          Net Profit portion
        </span>
        <span className="ml-auto">Click a segment to cross-filter</span>
      </div>
    </div>
  );
};

/* 3. Country Donut Chart */
export const CountryDonutChart: React.FC<{
  data: DimensionMetric[];
  selectedCountry: string;
  onSelectCountry: (country: string) => void;
}> = ({ data, selectedCountry, onSelectCountry }) => {
  const totalSales = data.reduce((acc, d) => acc + Math.max(0, d.sales), 0) || 1;
  const radius = 64;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  if (data.length === 0) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">
        No country data matches current filters.
      </div>
    );
  }

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-44 h-44 shrink-0">
        <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
          {data.map((d, idx) => {
            const fraction = Math.max(0, d.sales) / totalSales;
            const dashLength = fraction * circumference;
            const offset = cumulativeOffset;
            cumulativeOffset += dashLength;
            const color = CHART_PALETTE[idx % CHART_PALETTE.length];
            const isActive =
              selectedCountry === 'ALL' || selectedCountry === d.name;

            return (
              <circle
                key={d.name}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={color}
                strokeWidth="22"
                strokeDasharray={`${dashLength} ${circumference - dashLength}`}
                strokeDashoffset={-offset}
                opacity={isActive ? 1 : 0.25}
                className="cursor-pointer transition-opacity duration-200"
                onClick={() =>
                  onSelectCountry(selectedCountry === d.name ? 'ALL' : d.name)
                }
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-[11px] text-slate-500">Total</span>
          <span className="font-display text-base font-bold text-slate-900 tabular-nums">
            {formatCurrency(totalSales, true)}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {data.map((d, idx) => {
          const color = CHART_PALETTE[idx % CHART_PALETTE.length];
          const isActive =
            selectedCountry === 'ALL' || selectedCountry === d.name;
          return (
            <button
              key={d.name}
              type="button"
              onClick={() =>
                onSelectCountry(selectedCountry === d.name ? 'ALL' : d.name)
              }
              className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-md text-xs hover:bg-slate-50 transition-colors ${
                isActive ? 'opacity-100' : 'opacity-45'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span className="font-medium text-slate-800 truncate">
                  {d.name}
                </span>
              </span>
              <span className="tabular-nums text-slate-600 shrink-0">
                {formatCurrency(d.sales, true)}{' '}
                <span className="text-slate-400">({d.sharePct.toFixed(1)}%)</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* 4. Gross-to-Net Waterfall Bridge */
export const GrossToNetBridge: React.FC<{ kpis: KpiSummary }> = ({ kpis }) => {
  const maxVal = Math.max(1, kpis.grossSales);
  const steps = [
    {
      label: 'Gross Sales',
      amount: kpis.grossSales,
      start: 0,
      end: kpis.grossSales,
      color: 'bg-blue-600',
    },
    {
      label: 'Discounts',
      amount: -kpis.totalDiscounts,
      start: kpis.totalSales,
      end: kpis.grossSales,
      color: 'bg-amber-500',
    },
    {
      label: 'Net Sales',
      amount: kpis.totalSales,
      start: 0,
      end: kpis.totalSales,
      color: 'bg-sky-600',
    },
    {
      label: 'COGS',
      amount: -kpis.totalCogs,
      start: Math.max(0, kpis.totalProfit),
      end: kpis.totalSales,
      color: 'bg-slate-400',
    },
    {
      label: 'Net Profit',
      amount: kpis.totalProfit,
      start: 0,
      end: Math.max(0, kpis.totalProfit),
      color: kpis.totalProfit >= 0 ? 'bg-emerald-600' : 'bg-red-600',
    },
  ];

  return (
    <div className="space-y-3">
      {steps.map((s) => {
        const leftPct = (Math.max(0, s.start) / maxVal) * 100;
        const widthPct = Math.max(
          1.5,
          ((Math.max(0, s.end) - Math.max(0, s.start)) / maxVal) * 100
        );
        return (
          <div key={s.label} className="grid grid-cols-12 items-center gap-3">
            <span className="col-span-3 text-xs font-medium text-slate-700 truncate">
              {s.label}
            </span>
            <div className="col-span-6 h-5 bg-slate-100 rounded relative overflow-hidden">
              <div
                className={`h-full rounded ${s.color} transition-all duration-300`}
                style={{
                  marginLeft: `${leftPct}%`,
                  width: `${widthPct}%`,
                }}
              />
            </div>
            <span className="col-span-3 text-right text-xs font-mono-nums font-medium text-slate-800">
              {formatCurrency(s.amount, true)}
            </span>
          </div>
        );
      })}
    </div>
  );
};

/* 5. Discount Band Impact Chart */
export const DiscountImpactChart: React.FC<{
  data: DimensionMetric[];
  selectedBand: string;
  onSelectBand: (band: string) => void;
}> = ({ data, selectedBand, onSelectBand }) => {
  const maxSales = Math.max(1, ...data.map((d) => d.sales));

  return (
    <div className="space-y-3">
      {data.map((d) => {
        const isActive = selectedBand === 'ALL' || selectedBand === d.name;
        const discountPct =
          d.grossSales !== 0 ? (d.discounts / d.grossSales) * 100 : 0;
        return (
          <button
            key={d.name}
            type="button"
            onClick={() =>
              onSelectBand(selectedBand === d.name ? 'ALL' : d.name)
            }
            className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
              selectedBand === d.name
                ? 'border-blue-600 bg-blue-50/40'
                : 'border-slate-200 hover:bg-slate-50'
            } ${isActive ? 'opacity-100' : 'opacity-50'}`}
          >
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-slate-900">
                {d.name} Discount
              </span>
              <span className="tabular-nums text-slate-600">
                {d.dealCount} deals · {discountPct.toFixed(1)}% avg discount ·{' '}
                <span
                  className={
                    d.marginPct >= 0
                      ? 'text-emerald-700 font-semibold'
                      : 'text-red-600 font-semibold'
                  }
                >
                  {d.marginPct.toFixed(1)}% margin
                </span>
              </span>
            </div>
            <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-600 rounded-full"
                style={{ width: `${(d.sales / maxSales) * 100}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
              <span>Net Sales: {formatCurrency(d.sales, true)}</span>
              <span>Profit: {formatCurrency(d.profit, true)}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
};

/* 6. Country x Segment Matrix Heatmap */
export const CountrySegmentMatrix: React.FC<{
  countries: string[];
  segments: string[];
  cells: Record<string, MatrixCell>;
  maxSales: number;
  maxProfit: number;
  onCellClick: (country: string, segment: string) => void;
}> = ({ countries, segments, cells, maxSales, maxProfit, onCellClick }) => {
  const [metric, setMetric] = useState<'sales' | 'profit' | 'margin'>('sales');

  if (countries.length === 0 || segments.length === 0) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">
        No matrix cells match active filters.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          Click any cell to filter the report by that Country and Segment
        </p>
        <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
          {(['sales', 'profit', 'margin'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMetric(m)}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                metric === m
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {m === 'sales' ? 'Net Sales' : m === 'profit' ? 'Profit' : 'Margin %'}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className="text-left py-2 pr-4 font-semibold text-slate-600">
                Country / Segment
              </th>
              {segments.map((seg) => (
                <th
                  key={seg}
                  className="text-right py-2 px-3 font-semibold text-slate-600 whitespace-nowrap"
                >
                  {seg}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {countries.map((country) => (
              <tr key={country}>
                <td className="py-2.5 pr-4 font-medium text-slate-800 whitespace-nowrap">
                  {country}
                </td>
                {segments.map((seg) => {
                  const cell = cells[`${country}__${seg}`];
                  if (!cell) {
                    return (
                      <td
                        key={seg}
                        className="py-2.5 px-3 text-right text-slate-300 tabular-nums"
                      >
                        —
                      </td>
                    );
                  }

                  let bgStyle: React.CSSProperties = {};
                  if (metric === 'sales') {
                    const intensity = Math.min(0.28, (cell.sales / (maxSales || 1)) * 0.28);
                    bgStyle = { backgroundColor: `rgba(37, 99, 235, ${intensity.toFixed(3)})` };
                  } else if (metric === 'profit') {
                    const intensity = Math.min(
                      0.28,
                      (Math.abs(cell.profit) / (maxProfit || 1)) * 0.28
                    );
                    bgStyle = {
                      backgroundColor:
                        cell.profit >= 0
                          ? `rgba(22, 163, 74, ${intensity.toFixed(3)})`
                          : `rgba(220, 38, 38, ${intensity.toFixed(3)})`,
                    };
                  } else {
                    const intensity = Math.min(0.28, (Math.abs(cell.marginPct) / 60) * 0.28);
                    bgStyle = {
                      backgroundColor:
                        cell.marginPct >= 0
                          ? `rgba(13, 148, 136, ${intensity.toFixed(3)})`
                          : `rgba(220, 38, 38, ${intensity.toFixed(3)})`,
                    };
                  }

                  return (
                    <td key={seg} className="p-1">
                      <button
                        type="button"
                        onClick={() => onCellClick(country, seg)}
                        style={bgStyle}
                        className="w-full px-3 py-2 rounded-md text-right font-mono-nums text-slate-900 hover:ring-1 hover:ring-blue-600 transition-all"
                      >
                        {metric === 'sales' && formatCurrency(cell.sales, true)}
                        {metric === 'profit' && formatCurrency(cell.profit, true)}
                        {metric === 'margin' && `${cell.marginPct.toFixed(1)}%`}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* 7. Country Trend Multi-Line Chart */
export const CountryTrendLines: React.FC<{
  series: CountryTrendSeries[];
}> = ({ series }) => {
  if (series.length === 0 || (series[0]?.points.length ?? 0) < 2) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">
        Need at least 2 time periods to plot country trends.
      </div>
    );
  }

  const width = 760;
  const height = 240;
  const pad = { top: 16, right: 20, bottom: 36, left: 60 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const allVals = series.flatMap((s) => s.points.map((p) => p.sales));
  const maxVal = Math.max(1, ...allVals);
  const pointCount = series[0].points.length;

  const xPos = (i: number) =>
    pad.left + (i / Math.max(1, pointCount - 1)) * plotW;
  const yPos = (v: number) => pad.top + plotH - (v / maxVal) * plotH;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
        {series.map((s, idx) => (
          <span key={s.country} className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-0.5"
              style={{
                backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length],
              }}
            />
            {s.country}
          </span>
        ))}
      </div>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto min-w-[500px]">
          {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
            const val = maxVal * t;
            const y = yPos(val);
            return (
              <g key={idx}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray={idx === 0 ? undefined : '3 3'}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[11px] font-mono-nums"
                >
                  {formatCurrency(val, true)}
                </text>
              </g>
            );
          })}

          {series[0].points.map((pt, i) => {
            if (pointCount > 10 && i % 2 !== 0 && i !== pointCount - 1) return null;
            return (
              <text
                key={pt.monthKey}
                x={xPos(i)}
                y={height - 10}
                textAnchor="middle"
                className="fill-slate-500 text-[10px]"
              >
                {pt.monthLabel}
              </text>
            );
          })}

          {series.map((s, idx) => {
            const color = CHART_PALETTE[idx % CHART_PALETTE.length];
            const pts = s.points
              .map((p, i) => `${xPos(i).toFixed(1)},${yPos(p.sales).toFixed(1)}`)
              .join(' ');
            return (
              <polyline
                key={s.country}
                fill="none"
                stroke={color}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={pts}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
};
