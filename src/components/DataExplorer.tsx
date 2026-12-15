import React, { useState, useMemo } from 'react';
import { Download, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { FinancialRow } from '../utils/sheetParser';
import { formatCurrency, formatNumber } from '../utils/analytics';

interface DataExplorerProps {
  rows: FinancialRow[];
  headers: string[];
  changedFingerprints: Set<string>;
  sourceName: string;
}

type SortKey =
  | 'rowIndex'
  | 'segment'
  | 'country'
  | 'product'
  | 'discountBand'
  | 'unitsSold'
  | 'sales'
  | 'cogs'
  | 'profit'
  | 'monthKey';

export const DataExplorer: React.FC<DataExplorerProps> = ({
  rows,
  headers,
  changedFingerprints,
  sourceName,
}) => {
  const [sortKey, setSortKey] = useState<SortKey>('rowIndex');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = av - bv;
      } else {
        cmp = String(av).localeCompare(String(bv));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [rows, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = sortedRows.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'rowIndex' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const handleExportCsv = () => {
    const exportHeaders =
      headers.length > 0
        ? headers
        : [
            'Segment',
            'Country',
            'Product',
            'Discount Band',
            'Units Sold',
            'Gross Sales',
            'Discounts',
            'Sales',
            'COGS',
            'Profit',
            'Date',
          ];

    const escapeCell = (val: string) => {
      if (val.includes(',') || val.includes('"') || val.includes('\n')) {
        return `"${val.replace(/"/g, '""')}"`;
      }
      return val;
    };

    const lines = [
      exportHeaders.map(escapeCell).join(','),
      ...sortedRows.map((r) =>
        exportHeaders
          .map((h) => escapeCell(r.raw[h] ?? ''))
          .join(',')
      ),
    ];

    const blob = new Blob([lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sourceName.replace(/[^a-z0-9_-]+/gi, '_')}_filtered.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: { key: SortKey; label: string; align: 'left' | 'right' }[] = [
    { key: 'rowIndex', label: 'Row', align: 'left' },
    { key: 'segment', label: 'Segment', align: 'left' },
    { key: 'country', label: 'Country', align: 'left' },
    { key: 'product', label: 'Product', align: 'left' },
    { key: 'discountBand', label: 'Discount Band', align: 'left' },
    { key: 'unitsSold', label: 'Units', align: 'right' },
    { key: 'sales', label: 'Net Sales', align: 'right' },
    { key: 'cogs', label: 'COGS', align: 'right' },
    { key: 'profit', label: 'Profit', align: 'right' },
    { key: 'monthKey', label: 'Period', align: 'right' },
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Live Sheet Records
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Showing {sortedRows.length} filtered rows
            {changedFingerprints.size > 0
              ? ` · ${changedFingerprints.size} updated in latest sync`
              : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={sortedRows.length === 0}
          className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg inline-flex items-center gap-2 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download CSV</span>
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`py-2.5 px-3 font-semibold text-slate-600 whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSort(col.key)}
                    className={`inline-flex items-center gap-1 hover:text-slate-900 ${
                      col.align === 'right' ? 'flex-row-reverse' : ''
                    }`}
                  >
                    <span>{col.label}</span>
                    <ArrowUpDown
                      className={`w-3 h-3 ${
                        sortKey === col.key ? 'text-blue-600' : 'text-slate-400'
                      }`}
                    />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="py-10 text-center text-slate-500"
                >
                  No records match the current filters.
                </td>
              </tr>
            ) : (
              pageRows.map((r) => {
                const isChanged = changedFingerprints.has(r.fingerprint);
                return (
                  <tr
                    key={`${r.rowIndex}-${r.fingerprint}`}
                    className={`h-10 transition-colors hover:bg-slate-50 ${
                      isChanged ? 'bg-blue-50/70' : ''
                    }`}
                  >
                    <td className="px-3 text-slate-400 font-mono-nums">
                      {r.rowIndex}
                    </td>
                    <td className="px-3 font-medium text-slate-900 whitespace-nowrap">
                      {r.segment}
                    </td>
                    <td className="px-3 text-slate-700 whitespace-nowrap">
                      {r.country}
                    </td>
                    <td className="px-3 text-slate-700 whitespace-nowrap">
                      {r.product}
                    </td>
                    <td className="px-3 text-slate-600 whitespace-nowrap">
                      {r.discountBand}
                    </td>
                    <td className="px-3 text-right font-mono-nums text-slate-700">
                      {formatNumber(r.unitsSold)}
                    </td>
                    <td className="px-3 text-right font-mono-nums text-slate-900 font-medium">
                      {formatCurrency(r.sales)}
                    </td>
                    <td className="px-3 text-right font-mono-nums text-slate-600">
                      {formatCurrency(r.cogs)}
                    </td>
                    <td
                      className={`px-3 text-right font-mono-nums font-medium ${
                        r.profit >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {formatCurrency(r.profit)}
                    </td>
                    <td className="px-3 text-right text-slate-500 whitespace-nowrap">
                      {r.monthLabel}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage === 1}
              className="h-8 px-2.5 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage === totalPages}
              className="h-8 px-2.5 border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
