"use client";
import { FileDown, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { useMemo, useState } from "react";
import { FilterBar, type Filters } from "@/components/ui/filter-bar";
import { useToast } from "@/components/ui/toast";
import { Badge, Button, Card, PageHeader } from "@/components/ui";
import { presetRange } from "@/lib/dates";
import { exportCsv, exportExcel, exportPdf } from "@/lib/export";
import { cn } from "@/lib/format";
import { buildReport, REPORTS, type ReportKind } from "@/lib/reports";
import { useFactory } from "@/lib/store";
import { tr, withLang } from "@/lib/i18n";

export default function ReportsPage() {
  const { data, now } = useFactory();
  const toast = useToast();
  const [kind, setKind] = useState<ReportKind>("daily");
  const [filters, setFilters] = useState<Filters>({ preset: "today", range: presetRange("today"), department: "all" });
  const [busy, setBusy] = useState<string | null>(null);
  const doc = useMemo(() => buildReport(kind, data, filters.range, filters.department, now), [kind, data, filters, now]);

  function choose(k: ReportKind) {
    setKind(k);
    const preset = REPORTS.find((r) => r.kind === k)!.preset;
    setFilters((f) => ({ ...f, preset, range: presetRange(preset) }));
  }
  async function run(fmt: "pdf" | "xlsx" | "csv") {
    setBusy(fmt);
    try {
      if (fmt === "pdf") await exportPdf(withLang("en", () => buildReport(kind, data, filters.range, filters.department, now))); else if (fmt === "xlsx") await exportExcel(doc); else exportCsv(doc);
      toast(tr("{title} exported as {fmt}", { title: doc.title, fmt: fmt.toUpperCase() }));
    } catch (e) { toast(e instanceof Error ? e.message : "Export failed", "error"); } finally { setBusy(null); }
  }

  return (
    <div className="space-y-5">
      <PageHeader title={tr("Reports & export")} subtitle={tr("Generate a report, preview it, then export to PDF, Excel or CSV")} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map((r) => (
          <button key={r.kind} onClick={() => choose(r.kind)}
            className={cn("card flex items-start gap-3 p-4 text-left transition hover:-translate-y-0.5", kind === r.kind && "ring-2 ring-glass-500")}>
            <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", kind === r.kind ? "bg-glass-600 text-white" : "bg-steel-100 text-steel-500 dark:bg-white/5")}><FileText className="h-4 w-4" /></span>
            <span><span className="block text-sm font-semibold">{tr(r.title)}</span><span className="muted text-xs">{tr(r.description)}</span></span>
          </button>
        ))}
      </div>

      <Card title={doc.title} subtitle={doc.subtitle}
        action={<div className="flex flex-wrap gap-2 no-print">
          <Button size="sm" variant="secondary" loading={busy === "pdf"} icon={<FileDown className="h-4 w-4" />} onClick={() => run("pdf")}>PDF</Button>
          <Button size="sm" variant="secondary" loading={busy === "xlsx"} icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => run("xlsx")}>{tr("Excel")}</Button>
          <Button size="sm" variant="secondary" loading={busy === "csv"} icon={<FileText className="h-4 w-4" />} onClick={() => run("csv")}>CSV</Button>
          <Button size="sm" variant="ghost" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>{tr("Print")}</Button>
        </div>}>
        <div className="no-print mb-4"><FilterBar value={filters} onChange={setFilters} /></div>
        {doc.isDemo && <Badge tone="warning" className="mb-4">{tr("Contains sample / demo data — the export is labelled accordingly")}</Badge>}
        <dl className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {doc.summary.map((s) => (
            <div key={s.label} className="rounded-xl bg-steel-100/70 p-3 dark:bg-white/[0.03]"><dt className="muted text-[11px]">{s.label}</dt><dd className="kpi-num mt-0.5 text-sm font-semibold">{s.value}</dd></div>
          ))}
        </dl>
        {doc.tables.map((t) => (
          <div key={t.title} className="mb-6">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">{t.title}<Badge>{tr("{n} rows", { n: t.rows.length })}</Badge></h3>
            {t.rows.length === 0 ? <p className="muted text-sm">{tr("No data for this period.")}</p> : (
              <div className="scrollbar-thin -mx-4 max-h-[420px] overflow-auto sm:-mx-5">
                <table className="w-full min-w-[720px] text-xs">
                  <thead className="sticky top-0 bg-white dark:bg-steel-900"><tr>{t.columns.map((c) => <th key={c.header} className="whitespace-nowrap border-b border-steel-200 px-3 py-2 text-left font-medium text-steel-500 first:pl-5 dark:border-white/5">{c.header}</th>)}</tr></thead>
                  <tbody>{t.rows.slice(0, 200).map((r, i) => (
                    <tr key={i} className="border-b border-steel-100 dark:border-white/[0.04]">{t.columns.map((c) => <td key={c.header} className="kpi-num whitespace-nowrap px-3 py-1.5 first:pl-5">{String(c.value(r) ?? "—")}</td>)}</tr>
                  ))}</tbody>
                </table>
                {t.rows.length > 200 && <p className="muted px-5 py-2 text-xs">{tr("Preview shows 200 of {n} rows — exports include all rows.", { n: t.rows.length })}</p>}
              </div>
            )}
          </div>
        ))}
      </Card>
    </div>
  );
}
