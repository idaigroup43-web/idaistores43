import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Filter, Search, X } from 'lucide-react';
import { PaymentModeTag } from './reportUtils';

export interface ColumnFilterAnchor {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export function getSplitModeFilterTokens(
  modeLabel?: string,
  modes?: PaymentModeTag[]
): string[] {
  const tokens = new Set<string>();
  if (modes && modes.length > 0) {
    for (const m of modes) {
      if (m.label?.trim()) tokens.add(m.label.trim());
    }
    if (modes.length > 1) {
      const joined = modes.map((m) => m.label.trim()).filter(Boolean).join(' + ');
      if (joined) tokens.add(joined);
    }
  } else if (modeLabel?.trim()) {
    const clean = modeLabel.trim();
    tokens.add(clean);
    if (clean.includes('+')) {
      for (const part of clean.split('+')) {
        if (part.trim()) tokens.add(part.trim());
      }
    }
  }
  if (tokens.size === 0) tokens.add('—');
  return Array.from(tokens);
}

export const ColumnFilterPopover: React.FC<{
  title?: string;
  options: string[];
  activeValues?: Set<string>;
  anchor: ColumnFilterAnchor;
  onApply: (selected: Set<string> | null) => void;
  onClose: () => void;
}> = ({ title, options, activeValues, anchor, onApply, onClose }) => {
  const popRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Set<string>>(() =>
    activeValues && activeValues.size > 0 ? new Set(activeValues) : new Set<string>()
  );

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, search]);

  useLayoutEffect(() => {
    const el = popRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = anchor.left;
    if (left + rect.width > vw - 12) {
      left = Math.max(12, anchor.right - rect.width);
    }
    if (left < 12) left = 12;

    let top = anchor.bottom + 6;
    if (top + rect.height > vh - 12) {
      const above = anchor.top - rect.height - 6;
      top = above >= 12 ? above : Math.max(12, vh - rect.height - 12);
    }
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
    el.style.visibility = 'visible';
  }, [anchor, filteredOptions.length]);

  useEffect(() => {
    const handlePointerDown = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      if (popRef.current?.contains(target)) return;
      if (target.closest('[data-col-filter-trigger="1"]') || target.closest('[data-auto-col-funnel="1"]')) {
        return;
      }
      onClose();
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const toggleOption = (val: string) => {
    setDraft((prev) => {
      const next = new Set(prev);
      if (next.has(val)) next.delete(val);
      else next.add(val);
      return next;
    });
  };

  const handleSelectAll = () => {
    setDraft((prev) => {
      const next = new Set(prev);
      for (const opt of filteredOptions) next.add(opt);
      return next;
    });
  };

  const handleDeselectAll = () => {
    if (!search.trim()) {
      setDraft(new Set());
      return;
    }
    setDraft((prev) => {
      const next = new Set(prev);
      for (const opt of filteredOptions) next.delete(opt);
      return next;
    });
  };

  const handleApply = () => {
    if (draft.size === 0 || (options.length > 0 && draft.size === options.length && options.every((o) => draft.has(o)))) {
      onApply(null);
    } else {
      onApply(new Set(draft));
    }
    onClose();
  };

  const handleClear = () => {
    onApply(null);
    onClose();
  };

  return createPortal(
    <div
      ref={popRef}
      data-col-filter-popover="1"
      className="fixed z-[9999] w-60 bg-white border border-slate-200 rounded-xl shadow-xl text-xs select-none invisible"
    >
      {/* Header: Select All / Deselect All */}
      <div className="px-3.5 pt-3 pb-2 border-b border-slate-100 flex items-center justify-between">
        <button
          type="button"
          onClick={handleSelectAll}
          className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
        >
          Select All
        </button>
        <button
          type="button"
          onClick={handleDeselectAll}
          className="text-xs font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
        >
          Deselect All
        </button>
      </div>

      {/* Quick Search when list is sizable */}
      {options.length > 6 && (
        <div className="px-3 pt-2 pb-1">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${title ? title.toLowerCase() : 'values'}...`}
              className="w-full pl-7 pr-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-indigo-400"
              autoFocus
            />
          </div>
        </div>
      )}

      {/* Checkbox List */}
      <div className="max-h-56 overflow-y-auto px-2 py-1.5 space-y-0.5">
        {filteredOptions.length === 0 ? (
          <div className="py-5 text-center text-[11px] text-slate-400">
            No values found
          </div>
        ) : (
          filteredOptions.map((opt) => {
            const checked = draft.has(opt);
            return (
              <label
                key={opt}
                className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-xs text-slate-700"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleOption(opt)}
                  className="sr-only"
                />
                <span
                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                    checked
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-white border-slate-300'
                  }`}
                >
                  {checked && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <span className="truncate font-medium" title={opt}>
                  {opt}
                </span>
              </label>
            );
          })
        )}
      </div>

      {/* Footer: Clear / Apply */}
      <div className="px-3.5 py-2.5 border-t border-slate-100 flex items-center justify-between bg-slate-50/50 rounded-b-xl">
        <button
          type="button"
          onClick={handleClear}
          className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
        >
          Clear
        </button>
        <button
          type="button"
          onClick={handleApply}
          className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shadow-xs"
        >
          Apply
        </button>
      </div>
    </div>,
    document.body
  );
};

export interface ColumnDefMap<T> {
  [colKey: string]: (row: T) => string | string[];
}

export function useColumnFilters<T>(
  allRows: T[],
  getters: ColumnDefMap<T>
) {
  const [filters, setFilters] = useState<Record<string, Set<string>>>({});
  const [openCol, setOpenCol] = useState<{
    key: string;
    title: string;
    anchor: ColumnFilterAnchor;
  } | null>(null);

  const getTokensForCol = useCallback(
    (row: T, colKey: string): string[] => {
      const getter = getters[colKey];
      if (!getter) return ['—'];
      const raw = getter(row);
      if (Array.isArray(raw)) {
        const cleaned = raw.map((x) => (x ?? '').trim()).filter(Boolean);
        return cleaned.length > 0 ? cleaned : ['—'];
      }
      const trimmed = String(raw ?? '').trim();
      return [trimmed || '—'];
    },
    [getters]
  );

  const filteredRows = useMemo(() => {
    const activeEntries = Object.entries(filters).filter(([, set]) => set && set.size > 0);
    if (activeEntries.length === 0) return allRows;
    return allRows.filter((row) =>
      activeEntries.every(([colKey, allowed]) => {
        const tokens = getTokensForCol(row, colKey);
        return tokens.some((tok) => allowed.has(tok));
      })
    );
  }, [allRows, filters, getTokensForCol]);

  const getUniqueOptions = useCallback(
    (colKey: string): string[] => {
      // Include values from rows matching all OTHER active filters so users can adjust multi-column filters naturally,
      // while keeping all options of the current column selectable.
      const otherEntries = Object.entries(filters).filter(
        ([k, set]) => k !== colKey && set && set.size > 0
      );
      const sourceRows =
        otherEntries.length === 0
          ? allRows
          : allRows.filter((row) =>
              otherEntries.every(([k, allowed]) => {
                const tokens = getTokensForCol(row, k);
                return tokens.some((tok) => allowed.has(tok));
              })
            );
      const set = new Set<string>();
      for (const r of sourceRows) {
        for (const tok of getTokensForCol(r, colKey)) {
          set.add(tok);
        }
      }
      // Ensure any currently active selections remain visible
      const curActive = filters[colKey];
      if (curActive) {
        for (const v of curActive) set.add(v);
      }
      return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    },
    [allRows, filters, getTokensForCol]
  );

  const openFilterFor = useCallback(
    (colKey: string, title: string, el: HTMLElement) => {
      const rect = el.getBoundingClientRect();
      setOpenCol((prev) =>
        prev?.key === colKey
          ? null
          : {
              key: colKey,
              title,
              anchor: {
                top: rect.top,
                left: rect.left,
                right: rect.right,
                bottom: rect.bottom,
              },
            }
      );
    },
    []
  );

  const applyFilter = useCallback((colKey: string, selected: Set<string> | null) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (!selected || selected.size === 0) {
        delete next[colKey];
      } else {
        next[colKey] = selected;
      }
      return next;
    });
  }, []);

  const clearAll = useCallback(() => {
    setFilters({});
    setOpenCol(null);
  }, []);

  const activeCount = Object.keys(filters).length;

  const popover = openCol ? (
    <ColumnFilterPopover
      title={openCol.title}
      options={getUniqueOptions(openCol.key)}
      activeValues={filters[openCol.key]}
      anchor={openCol.anchor}
      onApply={(sel) => applyFilter(openCol.key, sel)}
      onClose={() => setOpenCol(null)}
    />
  ) : null;

  return {
    rows: filteredRows,
    filters,
    activeCount,
    openColKey: openCol?.key || null,
    openFilterFor,
    clearAll,
    popover,
  };
}

export const FilterTh: React.FC<{
  label: string;
  colKey: string;
  align?: 'left' | 'right' | 'center';
  className?: string;
  active?: boolean;
  isOpen?: boolean;
  onOpen: (colKey: string, title: string, el: HTMLElement) => void;
}> = ({ label, colKey, align = 'left', className = '', active = false, isOpen = false, onOpen }) => {
  const justifyCls =
    align === 'right'
      ? 'justify-end'
      : align === 'center'
        ? 'justify-center'
        : 'justify-start';
  return (
    <th className={`py-2.5 px-3 ${className}`}>
      <div className={`inline-flex items-center gap-1 ${justifyCls} w-full`}>
        <span>{label}</span>
        <button
          type="button"
          data-col-filter-trigger="1"
          onClick={(e) => {
            e.stopPropagation();
            onOpen(colKey, label, e.currentTarget);
          }}
          title={`Filter ${label}`}
          className={`p-0.5 rounded transition-colors cursor-pointer shrink-0 ${
            active
              ? 'text-indigo-600 bg-indigo-50 hover:bg-indigo-100'
              : isOpen
                ? 'text-indigo-600 bg-slate-200/70'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/60'
          }`}
        >
          <Filter className={`w-3 h-3 ${active ? 'fill-indigo-600/20' : ''}`} />
        </button>
      </div>
    </th>
  );
};

export const ActiveColumnFilterBar: React.FC<{
  activeCount: number;
  visibleCount: number;
  totalCount: number;
  onClear: () => void;
}> = ({ activeCount, visibleCount, totalCount, onClear }) => {
  if (activeCount <= 0) return null;
  return (
    <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-800">
      <Filter className="w-3 h-3 text-indigo-600" />
      <span>
        {activeCount} filter{activeCount > 1 ? 's' : ''} active ({visibleCount}/{totalCount})
      </span>
      <button
        type="button"
        onClick={onClear}
        className="inline-flex items-center gap-0.5 text-indigo-700 hover:text-indigo-950 underline cursor-pointer ml-1"
      >
        <X className="w-3 h-3" />
        <span>Clear</span>
      </button>
    </div>
  );
};

/* =========================================================================
   AUTOMATIC TABLE HEADER FILTER LAYER (Covers EVERY report table seamlessly)
   ========================================================================= */

const FUNNEL_SVG_HTML =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" class="w-3 h-3 pointer-events-none"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>';

function extractCellTokens(td: HTMLTableCellElement | undefined): string[] {
  if (!td) return ['—'];
  const modeEls = td.querySelectorAll<HTMLElement>('[data-mode-label]');
  if (modeEls.length > 0) {
    const labels: string[] = [];
    modeEls.forEach((el) => {
      const lbl = (el.getAttribute('data-mode-label') || '').trim();
      if (lbl && !labels.includes(lbl)) labels.push(lbl);
    });
    if (labels.length > 1) {
      labels.push(labels.join(' + '));
    }
    return labels.length > 0 ? labels : ['—'];
  }
  const raw = (td.innerText || td.textContent || '').replace(/\s+/g, ' ').trim();
  return [raw || '—'];
}

function isPermanentSummaryRow(tr: HTMLTableRowElement): boolean {
  if (tr.dataset.noColFilterRow === 'true') return true;
  const cells = Array.from(tr.cells);
  if (cells.length === 0) return true;
  // Empty state or full-width banner row
  if (cells.some((c) => c.colSpan > 1)) return true;
  const cls = tr.className || '';
  const firstTxt = (cells[0]?.innerText || cells[0]?.textContent || '').trim().toLowerCase();
  if (
    firstTxt.startsWith('total') ||
    firstTxt.startsWith('combined') ||
    firstTxt.startsWith('grand total') ||
    firstTxt.startsWith('opening balance') ||
    firstTxt === 'net profit' ||
    firstTxt === 'gross profit'
  ) {
    return true;
  }
  if (cls.includes('bg-slate-100') && cls.includes('font-bold')) return true;
  return false;
}

function shouldSkipHeader(th: HTMLTableCellElement, table: HTMLTableElement, colIdx: number): boolean {
  if (th.colSpan > 1) return true;
  const title = (th.dataset.colTitle || th.innerText || th.textContent || '').replace(/\s+/g, ' ').trim();
  if (!title) return true;
  if (/^(actions?|details?|open)$/i.test(title)) return true;
  // Skip pure "History" column when cells only say "View Bills →"
  if (/^history$/i.test(title)) return true;
  const tbody = table.tBodies[0];
  if (tbody && tbody.rows.length > 0) {
    const firstDataRow = Array.from(tbody.rows).find((r) => !isPermanentSummaryRow(r));
    if (firstDataRow && firstDataRow.cells[colIdx]) {
      const cell = firstDataRow.cells[colIdx];
      if (cell.querySelector('button') && (cell.innerText || '').trim().length <= 14) {
        const txt = (cell.innerText || '').trim().toLowerCase();
        if (txt === 'view' || txt === 'open' || txt === 'delete' || txt === 'edit' || txt.includes('→')) {
          return true;
        }
      }
    }
  }
  return false;
}

export const AutoReportTableFilterLayer: React.FC<{
  activeKey: string;
  children: React.ReactNode;
}> = ({ activeKey, children }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const syncingRef = useRef(false);

  // Key format: `${tableIdx}::${colIdx}` -> Set<string>
  const [filters, setFilters] = useState<Record<string, Set<string>>>({});
  const [openState, setOpenState] = useState<{
    filterKey: string;
    title: string;
    options: string[];
    anchor: ColumnFilterAnchor;
  } | null>(null);
  const [hiddenStats, setHiddenStats] = useState<{ hidden: number; total: number }>({
    hidden: 0,
    total: 0,
  });

  // Reset filters whenever report tab changes
  useEffect(() => {
    setFilters({});
    setOpenState(null);
    setHiddenStats({ hidden: 0, total: 0 });
  }, [activeKey]);

  const syncDom = useCallback(() => {
    const root = containerRef.current;
    if (!root || syncingRef.current) return;
    syncingRef.current = true;

    try {
      const tables = Array.from(root.querySelectorAll<HTMLTableElement>('table')).filter(
        (t) =>
          t.dataset.nativeColFilter !== 'true' &&
          t.dataset.noColFilter !== 'true'
      );

      let totalDataRows = 0;
      let totalHiddenRows = 0;

      tables.forEach((table, tableIdx) => {
        table.dataset.autoTableIdx = String(tableIdx);
        const thead = table.tHead;
        if (!thead || thead.rows.length === 0) return;
        const headerRow = thead.rows[thead.rows.length - 1];
        const ths = Array.from(headerRow.cells);

        ths.forEach((th, colIdx) => {
          if (shouldSkipHeader(th, table, colIdx)) return;

          if (!th.dataset.colTitle) {
            th.dataset.colTitle = (th.innerText || th.textContent || '')
              .replace(/\s+/g, ' ')
              .trim();
          }
          const colTitle = th.dataset.colTitle;
          const filterKey = `${tableIdx}::${colIdx}`;
          const isActive = Boolean(filters[filterKey] && filters[filterKey].size > 0);

          let btn = th.querySelector<HTMLButtonElement>('button[data-auto-col-funnel="1"]');
          if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.dataset.autoColFunnel = '1';
            btn.title = `Filter ${colTitle}`;
            btn.innerHTML = FUNNEL_SVG_HTML;
            th.appendChild(btn);
          }

          btn.dataset.filterKey = filterKey;
          btn.dataset.colTitle = colTitle;
          btn.dataset.tableIdx = String(tableIdx);
          btn.dataset.colIdx = String(colIdx);
          btn.className = `ml-1 inline-flex items-center justify-center p-0.5 rounded align-middle transition-colors cursor-pointer ${
            isActive
              ? 'text-indigo-600 bg-indigo-100/80 hover:bg-indigo-100'
              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/70'
          }`;
        });

        // Filter tbody rows for this table
        const tableFilters = Object.entries(filters).filter(
          ([k, set]) => k.startsWith(`${tableIdx}::`) && set && set.size > 0
        );

        Array.from(table.tBodies).forEach((tbody) => {
          Array.from(tbody.rows).forEach((tr) => {
            if (isPermanentSummaryRow(tr)) {
              if (tr.hidden) tr.hidden = false;
              return;
            }
            totalDataRows += 1;
            if (tableFilters.length === 0) {
              if (tr.hidden) tr.hidden = false;
              return;
            }
            const visible = tableFilters.every(([k, allowed]) => {
              const colIdx = Number(k.split('::')[1]);
              const cell = tr.cells[colIdx];
              const tokens = extractCellTokens(cell);
              return tokens.some((tok) => allowed.has(tok));
            });
            if (tr.hidden !== !visible) tr.hidden = !visible;
            if (!visible) totalHiddenRows += 1;
          });
        });
      });

      setHiddenStats((prev) =>
        prev.hidden === totalHiddenRows && prev.total === totalDataRows
          ? prev
          : { hidden: totalHiddenRows, total: totalDataRows }
      );
    } finally {
      queueMicrotask(() => {
        syncingRef.current = false;
      });
    }
  }, [filters]);

  // Run sync on mount, filter updates, and any React subtree re-render/tab/filter updates
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    syncDom();

    const observer = new MutationObserver(() => {
      if (!syncingRef.current) {
        syncDom();
      }
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [syncDom, activeKey]);

  // Event delegation for clicking auto-injected funnel buttons
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const handleClick = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('button[data-auto-col-funnel="1"]');
      if (!btn) return;
      ev.stopPropagation();

      const filterKey = btn.dataset.filterKey || '';
      const colTitle = btn.dataset.colTitle || 'Column';
      const tableIdx = Number(btn.dataset.tableIdx);
      const colIdx = Number(btn.dataset.colIdx);

      const table = root.querySelector<HTMLTableElement>(
        `table[data-auto-table-idx="${tableIdx}"]`
      );
      if (!table) return;

      // Gather unique options from rows matching OTHER active filters on this table
      const otherTableFilters = Object.entries(filters).filter(
        ([k, set]) => k.startsWith(`${tableIdx}::`) && k !== filterKey && set && set.size > 0
      );

      const valueSet = new Set<string>();
      Array.from(table.tBodies).forEach((tbody) => {
        Array.from(tbody.rows).forEach((tr) => {
          if (isPermanentSummaryRow(tr)) return;
          const matchesOther = otherTableFilters.every(([k, allowed]) => {
            const cIdx = Number(k.split('::')[1]);
            const tokens = extractCellTokens(tr.cells[cIdx]);
            return tokens.some((t) => allowed.has(t));
          });
          if (!matchesOther) return;
          for (const tok of extractCellTokens(tr.cells[colIdx])) {
            valueSet.add(tok);
          }
        });
      });

      const curActive = filters[filterKey];
      if (curActive) {
        for (const v of curActive) valueSet.add(v);
      }

      const options = Array.from(valueSet).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      );
      const rect = btn.getBoundingClientRect();

      setOpenState((prev) =>
        prev?.filterKey === filterKey
          ? null
          : {
              filterKey,
              title: colTitle,
              options,
              anchor: {
                top: rect.top,
                left: rect.left,
                right: rect.right,
                bottom: rect.bottom,
              },
            }
      );
    };

    root.addEventListener('click', handleClick);
    return () => root.removeEventListener('click', handleClick);
  }, [filters]);

  const activeAutoCount = Object.keys(filters).length;

  return (
    <div ref={containerRef} className="space-y-2.5">
      {activeAutoCount > 0 && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-indigo-900 font-semibold">
            <Filter className="w-3.5 h-3.5 text-indigo-600" />
            <span>
              {activeAutoCount} column filter{activeAutoCount > 1 ? 's' : ''} active — showing{' '}
              {Math.max(0, hiddenStats.total - hiddenStats.hidden)} of {hiddenStats.total} rows
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setFilters({});
              setOpenState(null);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 font-semibold cursor-pointer"
          >
            <X className="w-3 h-3" />
            <span>Clear Column Filters</span>
          </button>
        </div>
      )}

      {children}

      {openState && (
        <ColumnFilterPopover
          title={openState.title}
          options={openState.options}
          activeValues={filters[openState.filterKey]}
          anchor={openState.anchor}
          onApply={(sel) => {
            setFilters((prev) => {
              const next = { ...prev };
              if (!sel || sel.size === 0) delete next[openState.filterKey];
              else next[openState.filterKey] = sel;
              return next;
            });
          }}
          onClose={() => setOpenState(null)}
        />
      )}
    </div>
  );
};
