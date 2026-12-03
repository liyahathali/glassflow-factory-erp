"use client";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/format";
import { EmptyState } from ".";
import { tr } from "@/lib/i18n";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sort?: (row: T) => string | number;
  className?: string;
  hideOnMobile?: boolean;
}

export function DataTable<T extends { id: string }>({
  rows, columns, search, pageSize = 12, empty = "No records yet", onRowClick, toolbar, mobileCard,
}: {
  rows: T[];
  columns: Column<T>[];
  search?: (row: T) => string;
  pageSize?: number;
  empty?: string;
  onRowClick?: (row: T) => void;
  toolbar?: ReactNode;
  /** Compact card renderer for small screens */
  mobileCard?: (row: T) => ReactNode;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    let r = rows;
    if (q && search) {
      const needle = q.toLowerCase();
      r = r.filter((x) => search(x).toLowerCase().includes(needle));
    }
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col?.sort) r = [...r].sort((a, b) => (col.sort!(a) > col.sort!(b) ? 1 : col.sort!(a) < col.sort!(b) ? -1 : 0) * sort.dir);
    }
    return r;
  }, [rows, q, search, sort, columns]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const p = Math.min(page, pages - 1);
  const slice = filtered.slice(p * pageSize, p * pageSize + pageSize);

  return (
    <div>
      {(search || toolbar) && (
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          {search && (
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel-400" />
              <input className="input pl-9" placeholder={tr("Search…")} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} aria-label={tr("Search")} />
            </div>
          )}
          {toolbar}
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState title={tr(empty)} />
      ) : (
        <>
          {mobileCard && <div className="space-y-2 md:hidden">{slice.map((r) => (
            <div key={r.id} onClick={() => onRowClick?.(r)} className={cn("rounded-xl border border-steel-200 p-3 dark:border-white/5", onRowClick && "cursor-pointer active:bg-steel-100 dark:active:bg-white/5")}>{mobileCard(r)}</div>
          ))}</div>}
          <div className={cn("scrollbar-thin -mx-4 overflow-x-auto sm:-mx-5", mobileCard && "hidden md:block")}>
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-y border-steel-200/80 text-left text-[11px] uppercase tracking-wider text-steel-500 dark:border-white/5">
                  {columns.map((c) => (
                    <th key={c.key} className={cn("whitespace-nowrap px-4 py-2.5 font-medium first:pl-4 sm:first:pl-5", c.hideOnMobile && "hidden lg:table-cell", c.className)}>
                      {c.sort ? (
                        <button className="inline-flex items-center gap-1 hover:text-steel-800 dark:hover:text-steel-200"
                          onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 1 ? -1 : 1 } : { key: c.key, dir: -1 }))}>
                          {tr(c.header)}
                          {sort?.key === c.key && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                        </button>
                      ) : tr(c.header)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slice.map((r) => (
                  <tr key={r.id} onClick={() => onRowClick?.(r)}
                    className={cn("border-b border-steel-100 transition last:border-0 dark:border-white/[0.04]", onRowClick && "cursor-pointer hover:bg-steel-50 dark:hover:bg-white/[0.03]")}>
                    {columns.map((c) => (
                      <td key={c.key} className={cn("whitespace-nowrap px-4 py-2.5 first:pl-4 sm:first:pl-5", c.hideOnMobile && "hidden lg:table-cell", c.className)}>{c.cell(r)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-steel-500">
            <span>{tr(filtered.length === 1 ? "{n} record" : "{n} records", { n: filtered.length.toLocaleString() })}</span>
            {pages > 1 && (
              <div className="flex items-center gap-1">
                <button className="rounded-lg p-1.5 hover:bg-steel-100 disabled:opacity-40 dark:hover:bg-white/5" disabled={p === 0} onClick={() => setPage(p - 1)} aria-label={tr("Previous page")}><ChevronLeft className="h-4 w-4" /></button>
                <span className="tabular-nums">{p + 1} / {pages}</span>
                <button className="rounded-lg p-1.5 hover:bg-steel-100 disabled:opacity-40 dark:hover:bg-white/5" disabled={p >= pages - 1} onClick={() => setPage(p + 1)} aria-label={tr("Next page")}><ChevronRight className="h-4 w-4" /></button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
