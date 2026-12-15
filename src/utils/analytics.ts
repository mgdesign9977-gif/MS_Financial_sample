import { FinancialRow } from './sheetParser';

export interface DashboardFilters {
  year: string; // 'ALL' or '2014'
  segment: string; // 'ALL' or specific
  country: string; // 'ALL' or specific
  product: string; // 'ALL' or specific
  discountBand: string; // 'ALL' or specific
  monthKey: string; // 'ALL' or '2014-06'
  searchQuery: string;
}

export const INITIAL_FILTERS: DashboardFilters = {
  year: 'ALL',
  segment: 'ALL',
  country: 'ALL',
  product: 'ALL',
  discountBand: 'ALL',
  monthKey: 'ALL',
  searchQuery: '',
};

export interface KpiSummary {
  totalSales: number;
  grossSales: number;
  totalDiscounts: number;
  totalCogs: number;
  totalProfit: number;
  profitMarginPct: number;
  discountRatePct: number;
  totalUnits: number;
  dealCount: number;
  profitableDeals: number;
  lossDeals: number;
  avgDealSales: number;
}

export interface TimeSeriesPoint {
  monthKey: string;
  monthLabel: string;
  year: number;
  monthNumber: number;
  sales: number;
  grossSales: number;
  cogs: number;
  profit: number;
  discounts: number;
  units: number;
  marginPct: number;
}

export interface DimensionMetric {
  name: string;
  sales: number;
  grossSales: number;
  discounts: number;
  cogs: number;
  profit: number;
  units: number;
  dealCount: number;
  marginPct: number;
  sharePct: number;
  avgSalePrice: number;
  avgMfgPrice: number;
}

export interface MatrixCell {
  country: string;
  segment: string;
  sales: number;
  profit: number;
  marginPct: number;
  units: number;
  deals: number;
}

export interface CountryTrendSeries {
  country: string;
  points: { monthKey: string; monthLabel: string; sales: number; profit: number }[];
}

export interface DashboardAnalytics {
  filteredRows: FinancialRow[];
  filterOptions: {
    years: string[];
    segments: string[];
    countries: string[];
    products: string[];
    discountBands: string[];
  };
  kpis: KpiSummary;
  timeSeries: TimeSeriesPoint[];
  bySegment: DimensionMetric[];
  byCountry: DimensionMetric[];
  byProduct: DimensionMetric[];
  byDiscountBand: DimensionMetric[];
  matrix: {
    countries: string[];
    segments: string[];
    cells: Record<string, MatrixCell>;
    maxSales: number;
    maxProfit: number;
  };
  countryTrends: CountryTrendSeries[];
}

export function filterRows(
  rows: FinancialRow[],
  filters: DashboardFilters
): FinancialRow[] {
  const q = filters.searchQuery.trim().toLowerCase();

  return rows.filter((r) => {
    if (filters.year !== 'ALL' && String(r.year) !== filters.year) return false;
    if (filters.segment !== 'ALL' && r.segment !== filters.segment) return false;
    if (filters.country !== 'ALL' && r.country !== filters.country) return false;
    if (filters.product !== 'ALL' && r.product !== filters.product) return false;
    if (
      filters.discountBand !== 'ALL' &&
      r.discountBand !== filters.discountBand
    ) {
      return false;
    }
    if (filters.monthKey !== 'ALL' && r.monthKey !== filters.monthKey) {
      return false;
    }
    if (q) {
      const hay = `${r.segment} ${r.country} ${r.product} ${r.discountBand} ${r.monthLabel} ${Object.values(r.raw).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function aggregateByDimension(
  rows: FinancialRow[],
  keyFn: (r: FinancialRow) => string,
  totalSalesAll: number,
  sortByOrder?: string[]
): DimensionMetric[] {
  const map = new Map<
    string,
    {
      sales: number;
      grossSales: number;
      discounts: number;
      cogs: number;
      profit: number;
      units: number;
      dealCount: number;
      salePriceSum: number;
      mfgPriceSum: number;
    }
  >();

  for (const r of rows) {
    const key = keyFn(r);
    const existing = map.get(key) || {
      sales: 0,
      grossSales: 0,
      discounts: 0,
      cogs: 0,
      profit: 0,
      units: 0,
      dealCount: 0,
      salePriceSum: 0,
      mfgPriceSum: 0,
    };
    existing.sales += r.sales;
    existing.grossSales += r.grossSales;
    existing.discounts += r.discounts;
    existing.cogs += r.cogs;
    existing.profit += r.profit;
    existing.units += r.unitsSold;
    existing.dealCount += 1;
    existing.salePriceSum += r.salePrice;
    existing.mfgPriceSum += r.manufacturingPrice;
    map.set(key, existing);
  }

  const list: DimensionMetric[] = Array.from(map.entries()).map(([name, m]) => ({
    name,
    sales: m.sales,
    grossSales: m.grossSales,
    discounts: m.discounts,
    cogs: m.cogs,
    profit: m.profit,
    units: m.units,
    dealCount: m.dealCount,
    marginPct: m.sales !== 0 ? (m.profit / m.sales) * 100 : 0,
    sharePct: totalSalesAll !== 0 ? (m.sales / totalSalesAll) * 100 : 0,
    avgSalePrice: m.dealCount > 0 ? m.salePriceSum / m.dealCount : 0,
    avgMfgPrice: m.dealCount > 0 ? m.mfgPriceSum / m.dealCount : 0,
  }));

  if (sortByOrder) {
    list.sort((a, b) => {
      const ia = sortByOrder.indexOf(a.name);
      const ib = sortByOrder.indexOf(b.name);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return b.sales - a.sales;
    });
  } else {
    list.sort((a, b) => b.sales - a.sales);
  }

  return list;
}

export function computeDashboardAnalytics(
  allRows: FinancialRow[],
  filters: DashboardFilters
): DashboardAnalytics {
  const years = Array.from(new Set(allRows.map((r) => String(r.year)))).sort();
  const segments = Array.from(new Set(allRows.map((r) => r.segment))).sort();
  const countries = Array.from(new Set(allRows.map((r) => r.country))).sort();
  const products = Array.from(new Set(allRows.map((r) => r.product))).sort();
  const bandOrder = ['None', 'Low', 'Medium', 'High'];
  const discountBands = Array.from(
    new Set(allRows.map((r) => r.discountBand))
  ).sort((a, b) => {
    const ia = bandOrder.indexOf(a);
    const ib = bandOrder.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    return a.localeCompare(b);
  });

  const filteredRows = filterRows(allRows, filters);

  let totalSales = 0;
  let grossSales = 0;
  let totalDiscounts = 0;
  let totalCogs = 0;
  let totalProfit = 0;
  let totalUnits = 0;
  let profitableDeals = 0;
  let lossDeals = 0;

  const timeMap = new Map<string, TimeSeriesPoint>();

  for (const r of filteredRows) {
    totalSales += r.sales;
    grossSales += r.grossSales;
    totalDiscounts += r.discounts;
    totalCogs += r.cogs;
    totalProfit += r.profit;
    totalUnits += r.unitsSold;
    if (r.profit >= 0) profitableDeals += 1;
    else lossDeals += 1;

    const tp = timeMap.get(r.monthKey) || {
      monthKey: r.monthKey,
      monthLabel: r.monthLabel,
      year: r.year,
      monthNumber: r.monthNumber,
      sales: 0,
      grossSales: 0,
      cogs: 0,
      profit: 0,
      discounts: 0,
      units: 0,
      marginPct: 0,
    };
    tp.sales += r.sales;
    tp.grossSales += r.grossSales;
    tp.cogs += r.cogs;
    tp.profit += r.profit;
    tp.discounts += r.discounts;
    tp.units += r.unitsSold;
    timeMap.set(r.monthKey, tp);
  }

  const timeSeries = Array.from(timeMap.values())
    .map((tp) => ({
      ...tp,
      marginPct: tp.sales !== 0 ? (tp.profit / tp.sales) * 100 : 0,
    }))
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey));

  const kpis: KpiSummary = {
    totalSales,
    grossSales,
    totalDiscounts,
    totalCogs,
    totalProfit,
    profitMarginPct: totalSales !== 0 ? (totalProfit / totalSales) * 100 : 0,
    discountRatePct: grossSales !== 0 ? (totalDiscounts / grossSales) * 100 : 0,
    totalUnits,
    dealCount: filteredRows.length,
    profitableDeals,
    lossDeals,
    avgDealSales: filteredRows.length > 0 ? totalSales / filteredRows.length : 0,
  };

  const bySegment = aggregateByDimension(
    filteredRows,
    (r) => r.segment,
    totalSales
  );
  const byCountry = aggregateByDimension(
    filteredRows,
    (r) => r.country,
    totalSales
  );
  const byProduct = aggregateByDimension(
    filteredRows,
    (r) => r.product,
    totalSales
  );
  const byDiscountBand = aggregateByDimension(
    filteredRows,
    (r) => r.discountBand,
    totalSales,
    bandOrder
  );

  // Country x Segment matrix
  const matrixCountries = Array.from(
    new Set(filteredRows.map((r) => r.country))
  ).sort();
  const matrixSegments = Array.from(
    new Set(filteredRows.map((r) => r.segment))
  ).sort();
  const cells: Record<string, MatrixCell> = {};
  let maxSales = 0;
  let maxProfit = 0;

  for (const r of filteredRows) {
    const key = `${r.country}__${r.segment}`;
    const cell = cells[key] || {
      country: r.country,
      segment: r.segment,
      sales: 0,
      profit: 0,
      marginPct: 0,
      units: 0,
      deals: 0,
    };
    cell.sales += r.sales;
    cell.profit += r.profit;
    cell.units += r.unitsSold;
    cell.deals += 1;
    cells[key] = cell;
  }

  Object.values(cells).forEach((c) => {
    c.marginPct = c.sales !== 0 ? (c.profit / c.sales) * 100 : 0;
    if (c.sales > maxSales) maxSales = c.sales;
    if (Math.abs(c.profit) > maxProfit) maxProfit = Math.abs(c.profit);
  });

  // Country monthly trends
  const allMonthKeys = timeSeries.map((t) => ({
    monthKey: t.monthKey,
    monthLabel: t.monthLabel,
  }));
  const countryTrends: CountryTrendSeries[] = matrixCountries.map((country) => {
    const countryRows = filteredRows.filter((r) => r.country === country);
    const byM = new Map<string, { sales: number; profit: number }>();
    for (const r of countryRows) {
      const m = byM.get(r.monthKey) || { sales: 0, profit: 0 };
      m.sales += r.sales;
      m.profit += r.profit;
      byM.set(r.monthKey, m);
    }
    return {
      country,
      points: allMonthKeys.map((mk) => ({
        monthKey: mk.monthKey,
        monthLabel: mk.monthLabel,
        sales: byM.get(mk.monthKey)?.sales ?? 0,
        profit: byM.get(mk.monthKey)?.profit ?? 0,
      })),
    };
  });

  return {
    filteredRows,
    filterOptions: {
      years,
      segments,
      countries,
      products,
      discountBands,
    },
    kpis,
    timeSeries,
    bySegment,
    byCountry,
    byProduct,
    byDiscountBand,
    matrix: {
      countries: matrixCountries,
      segments: matrixSegments,
      cells,
      maxSales,
      maxProfit,
    },
    countryTrends,
  };
}

export function formatCurrency(value: number, compact = false): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (compact) {
    if (abs >= 1_000_000_000) {
      return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
    }
    if (abs >= 1_000_000) {
      return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    }
    if (abs >= 1_000) {
      return `${sign}$${(abs / 1_000).toFixed(1)}K`;
    }
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: abs >= 100 ? 0 : 2,
  }).format(value);
}

export function formatNumber(value: number, compact = false): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (compact) {
    if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  }
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 1,
  }).format(value);
}
