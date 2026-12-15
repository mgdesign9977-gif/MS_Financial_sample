import React from 'react';
import { KpiSummary, TimeSeriesPoint, formatCurrency, formatNumber } from '../utils/analytics';

interface KpiScorecardStripProps {
  kpis: KpiSummary;
  timeSeries: TimeSeriesPoint[];
}

function MiniSparkline({
  values,
  color,
}: {
  values: number[];
  color: string;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const width = 76;
  const height = 24;

  const points = values
    .map((v, idx) => {
      const x = (idx / (values.length - 1)) * width;
      const y = height - ((v - min) / range) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export const KpiScorecardStrip: React.FC<KpiScorecardStripProps> = ({
  kpis,
  timeSeries,
}) => {
  const cards = [
    {
      label: 'Net Sales',
      value: formatCurrency(kpis.totalSales, true),
      sub: `${formatCurrency(kpis.avgDealSales, true)} avg / deal`,
      series: timeSeries.map((t) => t.sales),
      color: '#2563EB',
    },
    {
      label: 'Gross Sales',
      value: formatCurrency(kpis.grossSales, true),
      sub: `${formatCurrency(kpis.totalDiscounts, true)} discounts (${kpis.discountRatePct.toFixed(1)}%)`,
      series: timeSeries.map((t) => t.grossSales),
      color: '#0284C7',
    },
    {
      label: 'Total Profit',
      value: formatCurrency(kpis.totalProfit, true),
      sub: `${kpis.profitableDeals} profitable · ${kpis.lossDeals} loss rows`,
      series: timeSeries.map((t) => t.profit),
      color: kpis.totalProfit >= 0 ? '#16A34A' : '#DC2626',
    },
    {
      label: 'Profit Margin',
      value: `${kpis.profitMarginPct.toFixed(1)}%`,
      sub: 'Net profit / net sales',
      series: timeSeries.map((t) => t.marginPct),
      color: '#0F766E',
    },
    {
      label: 'Total COGS',
      value: formatCurrency(kpis.totalCogs, true),
      sub: `${kpis.totalSales ? ((kpis.totalCogs / kpis.totalSales) * 100).toFixed(1) : '0.0'}% of net sales`,
      series: timeSeries.map((t) => t.cogs),
      color: '#D97706',
    },
    {
      label: 'Units Sold',
      value: formatNumber(kpis.totalUnits, true),
      sub: `${formatNumber(kpis.dealCount)} records matched`,
      series: timeSeries.map((t) => t.units),
      color: '#475569',
    },
  ];

  return (
    <section
      aria-label="Key Financial Scorecards"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4"
    >
      {cards.map((card) => (
        <div
          key={card.label}
          className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {card.label}
            </span>
            <MiniSparkline values={card.series} color={card.color} />
          </div>
          <div>
            <p className="font-display text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {card.value}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums truncate">
              {card.sub}
            </p>
          </div>
        </div>
      ))}
    </section>
  );
};
