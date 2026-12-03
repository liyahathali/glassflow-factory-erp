"use client";
import { AlertOctagon, CheckCircle2, Factory, PackageCheck, PackageX, Plus, Target, Wrench } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, Tooltip, XAxis, YAxis } from "recharts";
import { ChartBox, SERIES, useChartTheme } from "@/components/charts/theme";
import { DowntimeForm, ProductionForm } from "@/components/production/forms";
import { DataTable, type Column } from "@/components/ui/data-table";
import { FilterBar, defaultFilters, type Filters } from "@/components/ui/filter-bar";
import { Badge, Button, Card, PageHeader, Progress, Select, StatCard, Tabs } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { downtimeMinutes, productionSummary, groupBy } from "@/lib/calculations";
import { fmtDateTime, fmtDay, fmtDuration } from "@/lib/dates";
import { fmtCompact, fmtNum, fmtPct } from "@/lib/format";
import { useMetrics, useSeries, type Bucket } from "@/lib/metrics";
import { can } from "@/lib/rbac";
import { THRESHOLDS } from "@/lib/rules";
import { useFactory, useLookups } from "@/lib/store";
import type { MachineDowntime, ProductionRecord } from "@/lib/types";
import { tr } from "@/lib/i18n";

function ProductionInner() {
  const { user } = useAuth();
  const { data, now } = useFactory();
  const lk = useLookups();
  const ct = useChartTheme();
  const params = useSearchParams();
  const [tab, setTab] = useState<"records" | "reports" | "downtime">("records");
  const [filters, setFilters] = useState<Filters>(defaultFilters("7d"));
  const [bucket, setBucket] = useState<Bucket>("day");
  const [line, setLine] = useState("all");
  const [editing, setEditing] = useState<ProductionRecord | null | "new">(null);
  const [dt, setDt] = useState<MachineDowntime | null | "new">(null);
  const m = useMetrics(filters.range, filters.department);
  const series = useSeries(filters.range, bucket, filters.department);
  const editable = can(user?.role, "production:edit");

  useEffect(() => { if (params.get("new") === "1" && editable) setEditing("new"); }, [params, editable]);

  const rows = useMemo(() => m.production.filter((p) => line === "all" || p.line_id === line)
    .sort((a, b) => (b.production_date + (b.start_time ?? "")).localeCompare(a.production_date + (a.start_time ?? ""))), [m.production, line]);
  const summary = productionSummary(rows);

  const byModel = useMemo(() => Array.from(groupBy(rows, (r) => r.bottle_type_id)).map(([id, rs]) => ({ id, name: lk.bottle.get(id)?.name ?? "?", ...productionSummary(rs) }))
    .sort((a, b) => b.actual - a.actual), [rows, lk]);
  const byShift = useMemo(() => data.shifts.map((s) => ({ shift: s, ...productionSummary(rows.filter((r) => r.shift_id === s.id)) })), [rows, data.shifts]);

  const columns: Column<ProductionRecord>[] = [
    { key: "date", header: "Date", cell: (r) => fmtDay(r.production_date), sort: (r) => r.production_date },
    { key: "line", header: "Line", cell: (r) => <span className="font-medium">{lk.line.get(r.line_id)?.code}</span>, sort: (r) => lk.line.get(r.line_id)?.code ?? "" },
    { key: "shift", header: "Shift", cell: (r) => lk.shift.get(r.shift_id)?.name, hideOnMobile: true },
    { key: "model", header: "Bottle model", cell: (r) => lk.bottle.get(r.bottle_type_id)?.name, hideOnMobile: true },
    { key: "target", header: "Target", cell: (r) => <span className="kpi-num">{fmtNum(r.target_qty)}</span>, sort: (r) => r.target_qty, className: "text-right" },
    { key: "actual", header: "Actual", cell: (r) => <span className="kpi-num">{fmtNum(r.actual_qty)}</span>, sort: (r) => r.actual_qty, className: "text-right" },
    { key: "rej", header: "Rejected", cell: (r) => <span className={`kpi-num ${r.rejection_pct > THRESHOLDS.rejectionPercent ? "text-rose-500" : ""}`}>{fmtNum(r.rejected_qty)}</span>, sort: (r) => r.rejected_qty, className: "text-right" },
    { key: "acc", header: "Accepted", cell: (r) => <span className="kpi-num font-medium">{fmtNum(r.accepted_qty)}</span>, sort: (r) => r.accepted_qty, className: "text-right" },
    { key: "eff", header: "Efficiency", cell: (r) => <div className="flex w-28 items-center gap-2"><Progress value={r.efficiency_pct} tone="auto" className="h-1.5" /><span className="kpi-num text-xs">{r.efficiency_pct.toFixed(0)}%</span></div>, sort: (r) => r.efficiency_pct },
    { key: "state", header: "", cell: (r) => r.is_closed ? <Badge tone="neutral">{tr("Closed")}</Badge> : <Badge tone="success">{tr("Running")}</Badge> },
  ];

  const dtRows = [...m.downtime].sort((a, b) => b.started_at.localeCompare(a.started_at));
  const dtColumns: Column<MachineDowntime>[] = [
    { key: "machine", header: "Machine", cell: (d) => <span className="font-medium">{lk.machine.get(d.machine_id)?.name}</span> },
    { key: "start", header: "Stopped", cell: (d) => fmtDateTime(d.started_at), sort: (d) => d.started_at },
    { key: "end", header: "Restarted", cell: (d) => d.ended_at ? fmtDateTime(d.ended_at) : <Badge tone="critical">{tr("Still down")}</Badge> },
    { key: "dur", header: "Duration", cell: (d) => <span className="kpi-num">{fmtDuration(downtimeMinutes(d, now))}</span>, sort: (d) => downtimeMinutes(d, now) },
    { key: "kind", header: "Type", cell: (d) => <Badge tone={d.kind === "unplanned" ? "critical" : "info"}>{tr(d.kind)}</Badge> },
    { key: "reason", header: "Reason", cell: (d) => d.reason },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title={tr("Production")} subtitle={tr("Accepted = Total − Rejected · Efficiency = Actual ÷ Target × 100 — calculated automatically")}
        actions={<>
          <FilterBar value={filters} onChange={setFilters} />
          {editable && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing("new")}>{tr("Log production")}</Button>}
        </>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label={tr("Target")} value={summary.target} icon={<Target className="h-4 w-4" />} tone="steel" />
        <StatCard label={tr("Manufactured")} value={summary.actual} icon={<Factory className="h-4 w-4" />} tone="glass" />
        <StatCard label={tr("Accepted")} value={summary.accepted} icon={<PackageCheck className="h-4 w-4" />} tone="emerald" />
        <StatCard label={tr("Rejected")} value={summary.rejected} icon={<PackageX className="h-4 w-4" />} tone="rose" hint={tr("{n} rejection", { n: fmtPct(summary.rejectionRate) })} />
        <StatCard label={tr("Efficiency")} value={summary.efficiency} format={(n) => `${n.toFixed(1)}%`} icon={<CheckCircle2 className="h-4 w-4" />} tone="violet" />
        <StatCard label={tr("Downtime")} value={m.downMin} format={(n) => fmtDuration(n)} icon={<Wrench className="h-4 w-4" />} tone="molten" hint={tr("{n} events", { n: m.downtime.length })} />
      </div>

      <Tabs value={tab} onChange={setTab} items={[{ value: "records", label: "Production runs" }, { value: "reports", label: "Daily / weekly / monthly" }, { value: "downtime", label: "Machine downtime" }]} />

      {tab === "records" && (
        <Card>
          <DataTable rows={rows} columns={columns} onRowClick={editable ? (r) => setEditing(r) : undefined}
            search={(r) => `${lk.line.get(r.line_id)?.name} ${lk.bottle.get(r.bottle_type_id)?.name} ${tr(lk.shift.get(r.shift_id)?.name ?? "")} ${r.production_date}`}
            toolbar={<Select aria-label={tr("Line filter")} className="w-48" value={line} onChange={(e) => setLine(e.target.value)}>
              <option value="all">{tr("All lines")}</option>{data.lines.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </Select>}
            empty={tr("No production recorded in this period")}
            mobileCard={(r) => (
              <div>
                <div className="flex items-center justify-between"><span className="font-medium">{lk.line.get(r.line_id)?.code} · {tr(lk.shift.get(r.shift_id)?.name ?? "")}</span><span className="kpi-num text-sm">{r.efficiency_pct.toFixed(0)}%</span></div>
                <div className="muted text-xs">{fmtDay(r.production_date)} · {lk.bottle.get(r.bottle_type_id)?.name}</div>
                <div className="mt-2 flex justify-between text-xs"><span>Actual {fmtNum(r.actual_qty)}</span><span className="text-rose-500">Rej {fmtNum(r.rejected_qty)}</span><span className="font-medium">Acc {fmtNum(r.accepted_qty)}</span></div>
                <Progress value={r.efficiency_pct} tone="auto" className="mt-2 h-1.5" />
              </div>
            )} />
        </Card>
      )}

      {tab === "reports" && (
        <div className="space-y-5">
          <Card title={tr("Production trend")} subtitle={tr("Target, actual and accepted with efficiency %")}
            action={<Tabs value={bucket} onChange={setBucket} items={[{ value: "day", label: "Daily" }, { value: "week", label: "Weekly" }, { value: "month", label: "Monthly" }]} />}>
            <ChartBox height={300}>
              <ComposedChart data={series.map((s) => ({ ...s, label: bucket === "month" ? s.key : fmtDay(s.key) }))}>
                <CartesianGrid stroke={ct.grid} vertical={false} />
                <XAxis dataKey="label" tick={ct.tick} axisLine={false} tickLine={false} />
                <YAxis yAxisId="q" tick={ct.tick} axisLine={false} tickLine={false} tickFormatter={fmtCompact} width={48} />
                <YAxis yAxisId="p" orientation="right" tick={ct.tick} axisLine={false} tickLine={false} unit="%" width={40} domain={[0, 130]} />
                <Tooltip {...ct.tooltip} formatter={(v: number, n: string) => (n === "Efficiency" ? `${v}%` : fmtNum(v))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="q" dataKey="target" name={tr("Target")} fill={SERIES[5]} opacity={0.45} radius={[4, 4, 0, 0]} />
                <Bar yAxisId="q" dataKey="accepted" name={tr("Accepted")} stackId="a" fill={SERIES[0]} />
                <Bar yAxisId="q" dataKey="rejected" name={tr("Rejected")} stackId="a" fill={SERIES[4]} radius={[4, 4, 0, 0]} />
                <Line yAxisId="p" type="monotone" dataKey="efficiency" name={tr("Efficiency")} stroke={SERIES[1]} strokeWidth={2} dot={false} />
              </ComposedChart>
            </ChartBox>
          </Card>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={tr("By bottle model")}>
              <ul className="space-y-3">
                {byModel.map((b) => (
                  <li key={b.id}>
                    <div className="mb-1 flex justify-between text-sm"><span>{b.name}</span><span className="kpi-num muted">{fmtNum(b.accepted)} acc · {fmtPct(b.rejectionRate)} rej</span></div>
                    <Progress value={b.actual} max={byModel[0]?.actual || 1} tone="glass" />
                  </li>
                ))}
                {byModel.length === 0 && <li className="muted py-6 text-center text-sm">{tr("No data")}</li>}
              </ul>
            </Card>
            <Card title={tr("Production per shift")}>
              <div className="grid gap-3 sm:grid-cols-3">
                {byShift.map((s) => (
                  <div key={s.shift.id} className="rounded-2xl bg-steel-100/70 p-4 dark:bg-white/[0.03]">
                    <div className="text-sm font-medium">{s.shift.name}</div>
                    <div className="kpi-num mt-1 text-xl font-semibold">{fmtCompact(s.actual)}</div>
                    <div className="muted text-xs">{fmtPct(s.efficiency)} eff · {fmtPct(s.rejectionRate)} rej</div>
                    <Progress value={s.efficiency} tone="auto" className="mt-2" />
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "downtime" && (
        <Card title={tr("Machine downtime")} subtitle={tr("Ongoing stoppages count towards effectiveness until restarted")}
          action={can(user?.role, "downtime:edit") && <Button size="sm" variant="amber" icon={<AlertOctagon className="h-4 w-4" />} onClick={() => setDt("new")}>{tr("Log downtime")}</Button>}>
          <DataTable rows={dtRows} columns={dtColumns} onRowClick={can(user?.role, "downtime:edit") ? (d) => setDt(d) : undefined}
            search={(d) => `${lk.machine.get(d.machine_id)?.name} ${d.reason}`} empty={tr("No downtime in this period 🎉")} />
        </Card>
      )}

      <ProductionForm open={editing !== null} record={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      <DowntimeForm open={dt !== null} record={dt === "new" ? null : dt} onClose={() => setDt(null)} />
    </div>
  );
}

export default function ProductionPage() {
  return <Suspense><ProductionInner /></Suspense>;
}
