"use client";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ReferenceLine, Tooltip, XAxis, YAxis,
} from "recharts";
import { addDays, parseISO, subDays } from "date-fns";
import { ChartBox, SERIES, useChartTheme } from "@/components/charts/theme";
import { FilterBar, defaultFilters, type Filters } from "@/components/ui/filter-bar";
import { Card, Gauge, PageHeader, Tabs } from "@/components/ui";
import { downtimeMinutes, groupBy } from "@/lib/calculations";
import { daysInRange, fmtDay, ymd } from "@/lib/dates";
import { cn, fmtCompact, fmtNum } from "@/lib/format";
import { useMetrics, useSeries, type Bucket } from "@/lib/metrics";
import { useFactory } from "@/lib/store";
import { tr } from "@/lib/i18n";

export default function AnalyticsPage() {
  const ct = useChartTheme();
  const { now } = useFactory();
  const [filters, setFilters] = useState<Filters>(defaultFilters("30d"));
  const [bucket, setBucket] = useState<Bucket>("day");
  const m = useMetrics(filters.range, filters.department);
  const series = useSeries(filters.range, bucket, filters.department);

  // Same-length previous period for comparison
  const prevRange = useMemo(() => {
    const n = daysInRange(filters.range);
    const to = subDays(parseISO(filters.range.from), 1);
    return { from: ymd(addDays(to, -(n - 1))), to: ymd(to) };
  }, [filters.range]);
  const prev = useMetrics(prevRange, filters.department);

  const daily = useSeries(filters.range, "day", filters.department).filter((d) => d.target > 0);
  const targetDays = daily.filter((d) => d.actual >= d.target).length;
  const downByReason = Array.from(groupBy(m.downtime, (d) => d.reason)).map(([name, ds]) => ({ name, value: Math.round(ds.reduce((s, d) => s + downtimeMinutes(d, now), 0)) }))
    .sort((a, b) => b.value - a.value);
  const label = (k: string) => (bucket === "month" ? k : fmtDay(k));
  const data = series.map((s) => ({ ...s, label: label(s.key) }));

  const comparisons: { label: string; cur: number; prev: number; fmt: (n: number) => string; higherIsBetter: boolean }[] = [
    { label: tr("Factory effectiveness"), cur: m.eff.overall, prev: prev.eff.overall, fmt: (n) => `${n.toFixed(1)}%`, higherIsBetter: true },
    { label: tr("Production efficiency"), cur: m.prod.efficiency, prev: prev.prod.efficiency, fmt: (n) => `${n.toFixed(1)}%`, higherIsBetter: true },
    { label: tr("Bottles accepted"), cur: m.prod.accepted, prev: prev.prod.accepted, fmt: fmtCompact, higherIsBetter: true },
    { label: tr("Rejection rate"), cur: m.prod.rejectionRate, prev: prev.prod.rejectionRate, fmt: (n) => `${n.toFixed(2)}%`, higherIsBetter: false },
    { label: tr("Loading efficiency (SLA)"), cur: m.trucks.slaCompliance, prev: prev.trucks.slaCompliance, fmt: (n) => `${n.toFixed(1)}%`, higherIsBetter: true },
    { label: tr("Avg truck turnaround"), cur: m.trucks.avgTurnaround, prev: prev.trucks.avgTurnaround, fmt: (n) => `${Math.round(n)} min`, higherIsBetter: false },
    { label: tr("Employee productivity"), cur: m.workCompletion, prev: prev.workCompletion, fmt: (n) => `${n.toFixed(1)}%`, higherIsBetter: true },
    { label: tr("Attendance rate"), cur: m.att.rate, prev: prev.att.rate, fmt: (n) => `${n.toFixed(1)}%`, higherIsBetter: true },
    { label: tr("Machine downtime"), cur: m.downMin, prev: prev.downMin, fmt: (n) => `${fmtNum(n)} min`, higherIsBetter: false },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title={tr("Factory effectiveness analytics")} subtitle={tr("Effectiveness = Availability × Performance × Quality (OEE method)")}
        actions={<><FilterBar value={filters} onChange={setFilters} /><Tabs value={bucket} onChange={setBucket} items={[{ value: "day", label: "Daily" }, { value: "week", label: "Weekly" }, { value: "month", label: "Monthly" }]} /></>} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {[
          ["Effectiveness", m.eff.overall, "#8b5cf6"], ["Production eff.", Math.min(m.prod.efficiency, 100), "#06b6d4"],
          ["Loading eff.", m.trucks.slaCompliance, "#10b981"], ["Productivity", Math.min(m.workCompletion, 100), "#f59e0b"],
          ["Quality", m.eff.quality, "#0ea5e9"], ["Target days", daily.length ? (targetDays / daily.length) * 100 : 0, "#f43f5e"],
        ].map(([l, v, c]) => (
          <div key={l as string} className="card grid place-items-center p-4"><Gauge value={v as number} label={l as string} size={118} color={c as string} /></div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={tr("Effectiveness trend")} subtitle={tr("Availability, performance and quality components")}>
          <ChartBox height={290}>
            <LineChart data={data}>
              <CartesianGrid stroke={ct.grid} vertical={false} />
              <XAxis dataKey="label" tick={ct.tick} axisLine={false} tickLine={false} />
              <YAxis tick={ct.tick} axisLine={false} tickLine={false} unit="%" width={44} domain={[0, 100]} />
              <Tooltip {...ct.tooltip} formatter={(v: number) => `${v}%`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="effectiveness" name={tr("Effectiveness")} stroke={SERIES[3]} strokeWidth={2.5} dot={false} />
              <Line type="monotone" dataKey="availability" name={tr("Availability")} stroke={SERIES[0]} dot={false} strokeDasharray="4 3" />
              <Line type="monotone" dataKey="performance" name={tr("Performance")} stroke={SERIES[1]} dot={false} strokeDasharray="4 3" />
              <Line type="monotone" dataKey="quality" name={tr("Quality")} stroke={SERIES[2]} dot={false} strokeDasharray="4 3" />
            </LineChart>
          </ChartBox>
        </Card>
        <Card title={tr("Downtime by cause")} subtitle={`${fmtNum(m.downMin)} minutes total`}>
          {downByReason.length === 0 ? <p className="muted py-16 text-center text-sm">No downtime 🎉</p> : (
            <ChartBox height={290}>
              <PieChart>
                <Pie data={downByReason} dataKey="value" nameKey="name" innerRadius={62} outerRadius={98} paddingAngle={2} stroke="none">
                  {downByReason.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
                </Pie>
                <Tooltip {...ct.tooltip} formatter={(v: number) => `${v} min`} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ChartBox>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={tr("Production efficiency & rejection")} subtitle={tr("Daily target achievement line at 100 %")}>
          <ChartBox height={260}>
            <BarChart data={data}>
              <CartesianGrid stroke={ct.grid} vertical={false} />
              <XAxis dataKey="label" tick={ct.tick} axisLine={false} tickLine={false} />
              <YAxis tick={ct.tick} axisLine={false} tickLine={false} unit="%" width={44} />
              <Tooltip {...ct.tooltip} formatter={(v: number) => `${v}%`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine y={100} stroke={SERIES[2]} strokeDasharray="4 4" />
              <Bar dataKey="efficiency" name={tr("Efficiency")} fill={SERIES[0]} radius={[4, 4, 0, 0]} />
              <Bar dataKey="rejectionRate" name={tr("Rejection %")} fill={SERIES[4]} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartBox>
        </Card>
        <Card title={tr("Loading & unloading")} subtitle={tr("Bottles moved by truck")}>
          <ChartBox height={260}>
            <AreaChart data={data}>
              <CartesianGrid stroke={ct.grid} vertical={false} />
              <XAxis dataKey="label" tick={ct.tick} axisLine={false} tickLine={false} />
              <YAxis tick={ct.tick} axisLine={false} tickLine={false} tickFormatter={fmtCompact} width={44} />
              <Tooltip {...ct.tooltip} formatter={(v: number) => fmtNum(v)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Area type="monotone" dataKey="loaded" name={tr("Loaded")} stroke={SERIES[0]} fill={SERIES[0]} fillOpacity={0.15} />
              <Area type="monotone" dataKey="unloaded" name={tr("Unloaded")} stroke={SERIES[1]} fill={SERIES[1]} fillOpacity={0.15} />
            </AreaChart>
          </ChartBox>
        </Card>
        <Card title={tr("Employee productivity & attendance")}>
          <ChartBox height={260}>
            <LineChart data={data}>
              <CartesianGrid stroke={ct.grid} vertical={false} />
              <XAxis dataKey="label" tick={ct.tick} axisLine={false} tickLine={false} />
              <YAxis tick={ct.tick} axisLine={false} tickLine={false} unit="%" width={44} domain={[50, 110]} />
              <Tooltip {...ct.tooltip} formatter={(v: number) => `${v}%`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="productivity" name={tr("Productivity")} stroke={SERIES[1]} strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="attendanceRate" name={tr("Attendance")} stroke={SERIES[2]} strokeWidth={2} dot={false} />
            </LineChart>
          </ChartBox>
        </Card>
        <Card title={tr("Machine downtime")} subtitle={tr("Minutes per period")}>
          <ChartBox height={260}>
            <BarChart data={data}>
              <CartesianGrid stroke={ct.grid} vertical={false} />
              <XAxis dataKey="label" tick={ct.tick} axisLine={false} tickLine={false} />
              <YAxis tick={ct.tick} axisLine={false} tickLine={false} width={44} />
              <Tooltip {...ct.tooltip} formatter={(v: number) => `${v} min`} />
              <Bar dataKey="downtime" name={tr("Downtime")} fill={SERIES[1]} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartBox>
        </Card>
      </div>

      <Card title={tr("Period comparison")} subtitle={`${fmtDay(filters.range.from)} – ${fmtDay(filters.range.to)} ${tr("vs previous {n} days", { n: daysInRange(filters.range) })}`}>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {comparisons.map((c) => {
            const delta = c.cur - c.prev;
            const good = delta === 0 ? null : (delta > 0) === c.higherIsBetter;
            const Icon = delta === 0 ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight;
            return (
              <div key={c.label} className="flex items-center justify-between rounded-xl bg-steel-100/70 px-3 py-2.5 dark:bg-white/[0.03]">
                <div><div className="text-xs text-steel-500">{c.label}</div><div className="kpi-num font-semibold">{c.fmt(c.cur)}</div></div>
                <div className={cn("flex items-center gap-1 text-xs font-medium", good === null ? "text-steel-400" : good ? "text-emerald-500" : "text-rose-500")}>
                  <Icon className="h-4 w-4" />{c.prev ? `${Math.abs((delta / c.prev) * 100).toFixed(1)}%` : "—"}
                  <span className="muted font-normal">vs {c.fmt(c.prev)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
