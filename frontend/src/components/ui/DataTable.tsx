import React, { useMemo, useState } from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';

export interface Column<T> {
  header: React.ReactNode;
  accessor?: keyof T | ((item: T) => React.ReactNode);
  sortValue?: (item: T) => string | number;
  className?: string;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  keyExtractor: (item: T) => string;
  onRowClick?: (item: T) => void;
  isLoading?: boolean;
  title?: string;
  subtitle?: string;
  headerIcon?: React.ReactNode;
  toolbarActions?: React.ReactNode;
  filterSlot?: React.ReactNode;
  searchable?: boolean;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  pageSize?: number;
  emptyMessage?: string;
  compact?: boolean;
}

export function DataTable<T>({
  columns,
  data,
  keyExtractor,
  onRowClick,
  isLoading,
  title,
  subtitle,
  headerIcon,
  toolbarActions,
  filterSlot,
  searchable = false,
  searchPlaceholder = 'Search records...',
  searchValue,
  onSearchChange,
  pageSize = 0,
  emptyMessage = 'No matching records found.',
  compact = false,
}: DataTableProps<T>) {
  const [sortIdx, setSortIdx] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const sortedData = useMemo(() => {
    if (sortIdx === null) return data;
    const col = columns[sortIdx];
    if (!col?.sortValue) return data;
    const getter = col.sortValue;
    return [...data].sort((a, b) => {
      const va = getter(a);
      const vb = getter(b);
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      return sortDir === 'asc'
        ? String(va ?? '').localeCompare(String(vb ?? ''))
        : String(vb ?? '').localeCompare(String(va ?? ''));
    });
  }, [data, columns, sortIdx, sortDir]);

  const effectivePageSize = pageSize > 0 ? pageSize : 0;
  const totalPages = effectivePageSize > 0 ? Math.max(1, Math.ceil(sortedData.length / effectivePageSize)) : 1;
  const safePage = Math.min(page, totalPages);

  const visibleData = useMemo(() => {
    if (effectivePageSize <= 0) return sortedData;
    const start = (safePage - 1) * effectivePageSize;
    return sortedData.slice(start, start + effectivePageSize);
  }, [sortedData, effectivePageSize, safePage]);

  const handleSort = (idx: number) => {
    if (!columns[idx]?.sortValue) return;
    if (sortIdx === idx) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortIdx(idx);
      setSortDir('asc');
    }
    setPage(1);
  };

  if (isLoading && data.length === 0) {
    return (
      <div className="w-full py-12 flex flex-col items-center justify-center space-y-3 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
        <div className="w-6 h-6 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-[#64748B] font-medium">Loading records...</p>
      </div>
    );
  }

  const hasToolbar = Boolean(title || searchable || filterSlot || toolbarActions);

  return (
    <div className="relative w-full border border-[#E2E8F0] rounded-xl bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)] overflow-hidden">
      {isLoading && (
        <div className="absolute top-0 left-0 right-0 z-20 h-0.5 overflow-hidden bg-blue-100">
          <div className="h-full w-full bg-[#2563EB] animate-pulse" />
        </div>
      )}

      {hasToolbar && (
        <div className="px-4 py-3 border-b border-[#EEF2F7] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 bg-white">
          <div className="flex items-center space-x-2.5">
            {headerIcon && <div className="shrink-0">{headerIcon}</div>}
            <div>
              {title && <h3 className="text-sm font-semibold text-[#0F172A]">{title}</h3>}
              {subtitle && <p className="text-xs text-[#64748B]">{subtitle}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {searchable && onSearchChange && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchValue ?? ''}
                  onChange={(e) => {
                    onSearchChange(e.target.value);
                    setPage(1);
                  }}
                  placeholder={searchPlaceholder}
                  className="pl-8 pr-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#0F172A] placeholder-[#94A3B8] focus:bg-white focus:border-[#2563EB] focus:outline-none w-52"
                />
              </div>
            )}
            {filterSlot}
            {toolbarActions}
          </div>
        </div>
      )}

      <div className="w-full overflow-x-auto">
        <table className="w-full text-left text-xs text-[#334155]">
          <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
            <tr>
              {columns.map((col, idx) => {
                const isSortable = Boolean(col.sortValue);
                const isActiveSort = sortIdx === idx;
                return (
                  <th
                    key={idx}
                    onClick={() => isSortable && handleSort(idx)}
                    className={`${compact ? 'px-3 py-2.5' : 'px-4 py-3'} whitespace-nowrap ${
                      isSortable ? 'cursor-pointer select-none hover:text-[#0F172A]' : ''
                    } ${col.className || ''}`}
                  >
                    <div className="inline-flex items-center space-x-1">
                      <span>{col.header}</span>
                      {isSortable && (
                        <span className="text-[#94A3B8]">
                          {isActiveSort ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-[#2563EB]" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-[#2563EB]" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-60" />
                          )}
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F7]">
            {visibleData.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-xs text-[#64748B]">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              visibleData.map((item) => (
                <tr
                  key={keyExtractor(item)}
                  onClick={() => onRowClick && onRowClick(item)}
                  className={`hover:bg-[#F8FAFC] transition-colors ${
                    onRowClick ? 'cursor-pointer' : ''
                  }`}
                >
                  {columns.map((col, idx) => (
                    <td
                      key={idx}
                      className={`${compact ? 'px-3 py-2.5' : 'px-4 py-3'} text-[#334155] ${col.className || ''}`}
                    >
                      {typeof col.accessor === 'function'
                        ? col.accessor(item)
                        : col.accessor
                        ? (item[col.accessor] as any)
                        : null}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {effectivePageSize > 0 && sortedData.length > effectivePageSize && (
        <div className="px-4 py-2.5 border-t border-[#EEF2F7] bg-[#F8FAFC] flex items-center justify-between text-xs text-[#64748B]">
          <span>
            Showing <strong className="text-[#0F172A]">{(safePage - 1) * effectivePageSize + 1}</strong>–
            <strong className="text-[#0F172A]">{Math.min(safePage * effectivePageSize, sortedData.length)}</strong> of{' '}
            <strong className="text-[#0F172A]">{sortedData.length}</strong>
          </span>
          <div className="flex items-center space-x-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1 rounded-md border border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-medium text-[#0F172A] tabular-nums">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 rounded-md border border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-40"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
