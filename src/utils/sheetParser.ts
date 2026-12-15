export interface FinancialRow {
  rowIndex: number;
  fingerprint: string;
  segment: string;
  country: string;
  product: string;
  discountBand: string;
  unitsSold: number;
  manufacturingPrice: number;
  salePrice: number;
  grossSales: number;
  discounts: number;
  sales: number;
  cogs: number;
  profit: number;
  dateStr: string;
  monthNumber: number;
  monthName: string;
  year: number;
  monthKey: string; // e.g. "2014-01"
  monthLabel: string; // e.g. "Jan 2014"
  raw: Record<string, string>;
}

export interface ParsedDataset {
  headers: string[];
  rows: FinancialRow[];
  isFinancialSchema: boolean;
  rawRowCount: number;
  gridHash: string;
  rowFingerprints: Set<string>;
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const FULL_MONTH_MAP: Record<string, number> = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
};

export function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField);
        if (currentRow.some((cell) => cell.trim() !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField);
        if (currentRow.some((cell) => cell.trim() !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.trim() !== '')) {
      rows.push(currentRow);
    }
  }

  return rows;
}

export function parseNumericValue(raw: string | undefined): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '$-' || trimmed === '$ -') {
    return 0;
  }

  // Accounting negative format e.g. "$ (4,533.75)" or "(1,200)"
  const isAccountingNegative = /\(.*\)/.test(trimmed);
  const cleaned = trimmed
    .replace(/[$€£¥,\s()]/g, '')
    .replace(/%$/, '');

  if (!cleaned || cleaned === '-') return 0;
  const parsed = Number(cleaned);
  if (Number.isNaN(parsed)) return 0;
  return isAccountingNegative ? -Math.abs(parsed) : parsed;
}

function normalizeKey(header: string): string {
  return header.trim().toLowerCase().replace(/\s+/g, ' ');
}

function hashString(str: string): string {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function parseMonthAndYear(
  dateStr: string,
  monthNumRaw: string,
  monthNameRaw: string,
  yearRaw: string
): { year: number; monthNumber: number; monthName: string } {
  let year = Math.round(parseNumericValue(yearRaw));
  let monthNumber = Math.round(parseNumericValue(monthNumRaw));
  let monthName = monthNameRaw?.trim() || '';

  if ((!monthNumber || monthNumber < 1 || monthNumber > 12) && monthName) {
    const mapped = FULL_MONTH_MAP[monthName.toLowerCase()];
    if (mapped) monthNumber = mapped;
  }

  if ((!year || !monthNumber) && dateStr) {
    const isoMatch = dateStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      year = year || Number(isoMatch[1]);
      monthNumber = monthNumber || Number(isoMatch[2]);
    } else {
      const slashMatch = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
      if (slashMatch) {
        const p1 = Number(slashMatch[1]);
        const p2 = Number(slashMatch[2]);
        const p3 = Number(slashMatch[3]);
        year = year || (p3 < 100 ? 2000 + p3 : p3);
        if (!monthNumber) {
          // If first part > 12 it's D/M/Y; otherwise if p1 === 1 and p2 <= 12 (like Financial_Sample 1/6/2014 = June), prefer monthNumRaw or p2
          monthNumber = p1 > 12 ? p2 : p2 <= 12 && p1 === 1 ? p2 : p1;
        }
      }
    }
  }

  if (!year) year = new Date().getFullYear();
  if (!monthNumber || monthNumber < 1 || monthNumber > 12) monthNumber = 1;
  if (!monthName) monthName = MONTH_NAMES[monthNumber - 1];

  return { year, monthNumber, monthName };
}

export function parseSheetGrid(grid: string[][]): ParsedDataset {
  if (!grid || grid.length === 0) {
    return {
      headers: [],
      rows: [],
      isFinancialSchema: false,
      rawRowCount: 0,
      gridHash: 'empty',
      rowFingerprints: new Set(),
    };
  }

  const rawHeaders = grid[0].map((h) => h.trim());
  const normalizedMap = new Map<string, number>();
  rawHeaders.forEach((h, idx) => {
    const k = normalizeKey(h);
    if (k && !normalizedMap.has(k)) {
      normalizedMap.set(k, idx);
    }
  });

  const findCol = (candidates: string[]): number => {
    for (const c of candidates) {
      const idx = normalizedMap.get(c);
      if (idx !== undefined) return idx;
    }
    return -1;
  };

  const colSegment = findCol(['segment', 'customer segment', 'channel']);
  const colCountry = findCol(['country', 'region', 'market', 'location']);
  const colProduct = findCol(['product', 'product name', 'item', 'sku']);
  const colDiscountBand = findCol(['discount band', 'discount tier', 'tier']);
  const colUnitsSold = findCol(['units sold', 'units', 'quantity', 'qty']);
  const colMfgPrice = findCol(['manufacturing price', 'unit cost', 'cost price']);
  const colSalePrice = findCol(['sale price', 'unit price', 'price']);
  const colGrossSales = findCol(['gross sales', 'gross revenue']);
  const colDiscounts = findCol(['discounts', 'discount', 'discount amount']);
  const colSales = findCol(['sales', 'net sales', 'revenue', 'total sales']);
  const colCogs = findCol(['cogs', 'cost of goods sold', 'cost']);
  const colProfit = findCol(['profit', 'net profit', 'margin']);
  const colDate = findCol(['date', 'order date', 'transaction date']);
  const colMonthNum = findCol(['month number', 'month num', 'month_number']);
  const colMonthName = findCol(['month name', 'month']);
  const colYear = findCol(['year']);

  const isFinancialSchema =
    colSales !== -1 || colGrossSales !== -1 || colProfit !== -1;

  // Fallback generic numeric / category detection if user links a custom sheet
  const fallbackDim1 = colSegment !== -1 ? colSegment : 0;
  const fallbackDim2 = colCountry !== -1 ? colCountry : rawHeaders.length > 1 ? 1 : 0;
  const fallbackDim3 = colProduct !== -1 ? colProduct : rawHeaders.length > 2 ? 2 : 0;

  const dataRows = grid.slice(1).filter((r) => r.some((cell) => cell && cell.trim() !== ''));
  const rowFingerprints = new Set<string>();

  const rows: FinancialRow[] = dataRows.map((cells, idx) => {
    const rawRecord: Record<string, string> = {};
    rawHeaders.forEach((h, cIdx) => {
      const key = h || `Column ${cIdx + 1}`;
      rawRecord[key] = (cells[cIdx] ?? '').trim();
    });

    const rowString = cells.map((c) => (c ?? '').trim()).join('|');
    const fingerprint = `${idx + 2}:${hashString(rowString)}`;
    rowFingerprints.add(fingerprint);

    const getCell = (cIdx: number) => (cIdx >= 0 ? (cells[cIdx] ?? '').trim() : '');

    const segment = getCell(colSegment) || (isFinancialSchema ? 'Unassigned' : getCell(fallbackDim1) || 'Row');
    const country = getCell(colCountry) || (isFinancialSchema ? 'Global' : getCell(fallbackDim2) || 'All');
    const product = getCell(colProduct) || (isFinancialSchema ? 'Standard' : getCell(fallbackDim3) || 'Item');
    const discountBand = getCell(colDiscountBand) || 'None';

    const unitsSold = parseNumericValue(getCell(colUnitsSold));
    const manufacturingPrice = parseNumericValue(getCell(colMfgPrice));
    const salePrice = parseNumericValue(getCell(colSalePrice));
    const grossSalesVal = parseNumericValue(getCell(colGrossSales));
    const discountsVal = parseNumericValue(getCell(colDiscounts));
    const salesVal = parseNumericValue(getCell(colSales));
    const cogsVal = parseNumericValue(getCell(colCogs));
    const profitVal = parseNumericValue(getCell(colProfit));

    const sales = salesVal || (grossSalesVal ? grossSalesVal - discountsVal : 0);
    const grossSales = grossSalesVal || sales + discountsVal;
    const cogs = cogsVal;
    const profit = colProfit !== -1 ? profitVal : sales - cogs;

    const dateStr = getCell(colDate);
    const { year, monthNumber, monthName } = parseMonthAndYear(
      dateStr,
      getCell(colMonthNum),
      getCell(colMonthName),
      getCell(colYear)
    );

    const monthKey = `${year}-${String(monthNumber).padStart(2, '0')}`;
    const shortMonth = MONTH_NAMES[monthNumber - 1] || monthName.slice(0, 3);
    const monthLabel = `${shortMonth} ${year}`;

    return {
      rowIndex: idx + 2,
      fingerprint,
      segment,
      country,
      product,
      discountBand,
      unitsSold,
      manufacturingPrice,
      salePrice,
      grossSales,
      discounts: discountsVal,
      sales,
      cogs,
      profit,
      dateStr: dateStr || monthLabel,
      monthNumber,
      monthName,
      year,
      monthKey,
      monthLabel,
      raw: rawRecord,
    };
  });

  const gridHash = hashString(
    grid.map((r) => r.map((c) => (c ?? '').trim()).join('\t')).join('\n')
  );

  return {
    headers: rawHeaders,
    rows,
    isFinancialSchema,
    rawRowCount: rows.length,
    gridHash,
    rowFingerprints,
  };
}
