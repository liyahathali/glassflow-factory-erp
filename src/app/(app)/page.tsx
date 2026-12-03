"use client";
import {
  AlertTriangle, ArrowDownToLine, ArrowUpFromLine, CheckCircle2, ClipboardList, Factory, Gauge as GaugeIcon,
  PackageX, Plus, Target, Truck, UserCheck, Users, Warehouse,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, Tooltip, XAxis, YAxis,
} from "recharts";
import { ChartBox, SERIES, useChartTheme } from "@/components/charts/theme";
import { TruckPipeline } from "@/components/trucks/pipeline";
import { Badge, Button, Card, Gauge, PageHeader, Progress, Skeleton, StatCard } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dayOf, fmtDay, presetRange, today } from "@/lib/dates";
import { fmtCompact, fmtNum, fmtPct } from "@/lib/format";
import { useMetrics, useSeries } from "@/lib/metrics";
import { can } from "@/lib/rbac";
import { useFactory, useLookups } from "@/lib/store";
import { format } from "date-fns";
import { ta as taLocale } from "date-fns/locale";
import { getLang, tr } from "@/lib/i18n";

const SEV_TONE = { info: "info", success: "success", warning: "warning", critical: "critical" } as const;

export default function DashboardPage() {
  const { user } = useAuth();
  const { data, loading, notificationsFor, now } = useFactory();
  const lk = useLookups();
  const router = useRouter();
  const ct = useChartTheme();
  const todayRange = useMemo(() => presetRange("today"), []);
  const weekRange = useMemo(() => { const y = presetRange("yesterday").to; const r = presetRange("7d", new Date(Date.now() - 864e5)); return { from: r.from, to: y }; }, []);
  const m = useMetrics(todayRange);
  const week = useSeries(weekRange);

  const t = today();
  const working = m.attendance.filter((a) => a.check_in && !a.check_out).length;
  const pendingOrders = data.orders.filter((o) => ["pending", "in_production", "partially_dispatched"].includes(o.status));
  const todaysTrucks = data.truckTx.filter((x) => dayOf(x.arrived_at) === t || x.status !== "exited");
  const alerts = notificationsFor(user?.role).slice(0, 6);

  const byLine = data.lines.map((l) => {
    const recs = m.production.filter((p) => p.line_id === l.id);
    const target = recs.reduce((s, r) => s + r.target_qty, 0);
    const actual = recs.reduce((s, r) => s + r.actual_qty, 0);
    return { name: l.code, target, actual, rejected: recs.reduce((s, r) => s + r.rejected_qty, 0), eff: target ? (actual / target) * 100 : 0 };
  });

  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const currentShift = data.shifts.find((s) => {
    const [sh] = s.start_time.split(":").map(Number); const [eh] = s.end_time.split(":").map(Number);
    return sh < eh ? hour >= sh && hour < eh : hour >= sh || hour < eh;
  });

  if (loading && data.lines.length === 0) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">{Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="h-[104px] rounded-2xl" />)}</div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${tr(greeting)}, ${user?.name.split(" ")[0] ?? ""}`}
        subtitle={<>{format(now, "EEEE, d MMMM yyyy", { locale: getLang() === "ta" ? taLocale : undefined })} · {currentShift ? <>{tr("Shift")} <strong>{tr(currentShift.name)}</strong> {tr("running")}</> : "No shift running"}</>}
        actions={<>
          {can(user?.role, "trucks:register") && <Link href="/trucks?new=1"><Button icon={<Plus className="h-4 w-4" />}>{tr("Register truck")}</Button></Link>}
          {can(user?.role, "production:edit") && <Link href="/production?new=1"><Button variant="secondary" icon={<Factory className="h-4 w-4" />}>{tr("Log production")}</Button></Link>}
        </>}
      />

      {/* KPI grid */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <StatCard label={tr("Bottles made today")} value={m.prod.actual} icon={<Factory className="h-4 w-4" />} tone="glass" live hint={tr("{n} accepted", { n: fmtNum(m.prod.accepted) })} onClick={() => router.push("/production")} />
        <StatCard label={tr("Bottles loaded")} value={m.trucks.bottlesLoaded} icon={<ArrowUpFromLine className="h-4 w-4" />} tone="emerald" hint={tr("{n} loading trips", { n: m.trucks.loadingTrips })} onClick={() => router.push("/trucks")} />
        <StatCard label={tr("Bottles unloaded")} value={m.trucks.bottlesUnloaded} icon={<ArrowDownToLine className="h-4 w-4" />} tone="molten" hint={tr("{n} unloading trips", { n: m.trucks.unloadingTrips })} onClick={() => router.push("/trucks")} />
        <StatCard label={tr("Trucks arrived")} value={m.trucks.arrivals} icon={<Truck className="h-4 w-4" />} tone="violet" hint={tr("avg turnaround {n}", { n: m.trucks.avgTurnaround ? Math.round(m.trucks.avgTurnaround) + "m" : "—" })} />
        <StatCard label={tr("Trucks inside")} value={data.truckTx.filter((x) => x.status !== "exited").length} icon={<Warehouse className="h-4 w-4" />} tone="steel" live hint={tr("in yard right now")} />
        <StatCard label={tr("Trucks completed")} value={m.trucks.completed} icon={<CheckCircle2 className="h-4 w-4" />} tone="emerald" hint={tr("{n} of arrivals", { n: fmtPct(m.trucks.completionRate, 0) })} />
        <StatCard label={tr("Employees present")} value={m.att.present} icon={<UserCheck className="h-4 w-4" />} tone="glass" hint={tr("{r} attendance · {a} absent", { r: fmtPct(m.att.rate, 0), a: m.att.absent })} onClick={() => router.push("/employees")} />
        <StatCard label={tr("Currently working")} value={working} icon={<Users className="h-4 w-4" />} tone="emerald" live hint={tr("checked in, not out")} />
        <div className="card col-span-2 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-steel-500"><span>{tr("Target vs actual (today)")}</span><Target className="h-4 w-4 text-glass-500" /></div>
          <div className="mt-2 flex items-baseline gap-2"><span className="kpi-num text-2xl font-semibold">{fmtCompact(m.prod.actual)}</span><span className="muted text-sm">/ {fmtCompact(m.prod.target)}</span></div>
          <Progress className="mt-3" value={m.prod.actual} max={m.prod.target || 1} tone="auto" label={tr("Target achievement")} />
          <div className="muted mt-1.5 text-xs">{tr("{n} of target for shifts started so far", { n: fmtPct(m.prod.efficiency) })}</div>
        </div>
        <StatCard label={tr("Factory efficiency")} value={m.eff.overall} format={(n) => `${n.toFixed(1)}%`} icon={<GaugeIcon className="h-4 w-4" />} tone="violet" hint={tr("Availability × Performance × Quality")} onClick={() => router.push("/analytics")} />
        <StatCard label={tr("Rejected / damaged")} value={m.prod.rejected} icon={<PackageX className="h-4 w-4" />} tone="rose" hint={tr("{n} rejection rate", { n: fmtPct(m.prod.rejectionRate) })} />
        <StatCard label={tr("Pending orders")} value={pendingOrders.length} icon={<ClipboardList className="h-4 w-4" />} tone="molten" hint={tr("{n} bottles to dispatch", { n: fmtCompact(pendingOrders.reduce((s, o) => s + o.quantity - o.dispatched_qty, 0)) })} onClick={() => router.push("/orders")} />
      </div>

      {/* Truck yard */}
      <Card title={tr("Truck yard · live")} subtitle={tr("Arrived → Waiting → Loading/Unloading → Completed → Exited")} action={<Link href="/trucks" className="text-xs font-medium text-glass-500 hover:underline">{tr("Manage trucks →")}</Link>}>
        <TruckPipeline txs={todaysTrucks} compact onSelect={() => router.push("/trucks")} />
      </Card>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={tr("Production by line · today")} subtitle={tr("Target vs actual vs rejected")}>
          <ChartBox height={270}>
            <BarChart data={byLine} barGap={4}>
              <CartesianGrid stroke={ct.grid} vertical={false} />
              <XAxis dataKey="name" tick={ct.tick} axisLine={false} tickLine={false} />
              <YAxis tick={ct.tick} axisLine={false} tickLine={false} tickFormatter={fmtCompact} width={44} />
              <Tooltip {...ct.tooltip} formatter={(v: number) => fmtNum(v)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="target" name={tr("Target")} fill={SERIES[5]} radius={[6, 6, 0, 0]} opacity={0.5} />
              <Bar dataKey="actual" name={tr("Actual")} fill={SERIES[0]} radius={[6, 6, 0, 0]} />
              <Bar dataKey="rejected" name={tr("Rejected")} fill={SERIES[4]} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ChartBox>
        </Card>
        <Card title={tr("Factory effectiveness · today")} subtitle={tr("OEE-style score")}>
          <div className="flex flex-col items-center gap-4">
            <Gauge value={m.eff.overall} label={tr("Effectiveness")} size={150} color="#8b5cf6" />
            <div className="grid w-full grid-cols-3 gap-2 text-center">
              {[["Availability", m.eff.availability, "#06b6d4"], ["Performance", m.eff.performance, "#f59e0b"], ["Quality", m.eff.quality, "#10b981"]].map(([l, v, c]) => (
                <div key={l as string} className="rounded-xl bg-steel-100/70 p-2 dark:bg-white/[0.03]">
                  <div className="kpi-num text-sm font-semibold" style={{ color: c as string }}>{(v as number).toFixed(1)}%</div>
                  <div className="muted text-[10px]">{tr(l as string)}</div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={tr("Last 7 completed days")} subtitle={tr("Manufactured vs target")}>
          <ChartBox height={240}>
            <AreaChart data={week.map((d) => ({ ...d, label: fmtDay(d.key) }))}>
              <defs>
                <linearGradient id="gActual" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={SERIES[0]} stopOpacity={0.35} /><stop offset="1" stopColor={SERIES[0]} stopOpacity={0} /></linearGradient>
              </defs>
              <CartesianGrid stroke={ct.grid} vertical={false} />
              <XAxis dataKey="label" tick={ct.tick} axisLine={false} tickLine={false} />
              <YAxis tick={ct.tick} axisLine={false} tickLine={false} tickFormatter={fmtCompact} width={44} />
              <Tooltip {...ct.tooltip} formatter={(v: number) => fmtNum(v)} />
              <Area type="monotone" dataKey="target" name={tr("Target")} stroke={SERIES[5]} strokeDasharray="5 4" fill="none" />
              <Area type="monotone" dataKey="actual" name={tr("Actual")} stroke={SERIES[0]} strokeWidth={2} fill="url(#gActual)" />
            </AreaChart>
          </ChartBox>
        </Card>
        <Card title={tr("Latest alerts")} action={<Link href="/notifications" className="text-xs font-medium text-glass-500 hover:underline">{tr("View all →")}</Link>}>
          {alerts.length === 0 ? <p className="muted py-8 text-center text-sm">{tr("All clear — no alerts.")}</p> : (
            <ul className="space-y-2">
              {alerts.map((a) => (
                <li key={a.id} className="flex gap-3 rounded-xl p-2 hover:bg-steel-100/60 dark:hover:bg-white/[0.03]">
                  <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${a.severity === "critical" ? "text-rose-500" : a.severity === "warning" ? "text-amber-500" : a.severity === "success" ? "text-emerald-500" : "text-sky-500"}`} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2"><span className="truncate text-sm font-medium">{tr(a.title)}</span>{!a.read && <Badge tone={SEV_TONE[a.severity]}>{tr("new")}</Badge>}</div>
                    <p className="muted line-clamp-2 text-xs">{a.message}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={tr("Rejections by line · today")}>
          {m.prod.rejected === 0 ? <p className="muted py-10 text-center text-sm">{tr("No rejections recorded today.")}</p> : (
            <ChartBox height={220}>
              <PieChart>
                <Pie data={byLine.filter((l) => l.rejected > 0)} dataKey="rejected" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3} stroke="none">
                  {byLine.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
                </Pie>
                <Tooltip {...ct.tooltip} formatter={(v: number) => fmtNum(v)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ChartBox>
          )}
        </Card>
        <Card title={tr("Line performance · today")}>
          <ul className="space-y-4">
            {byLine.map((l) => (
              <li key={l.name}>
                <div className="mb-1.5 flex justify-between text-sm"><span className="font-medium">{lk.line.get(data.lines.find((x) => x.code === l.name)!.id)?.name}</span><span className="kpi-num muted">{fmtPct(l.eff)}</span></div>
                <Progress value={l.eff} tone="auto" label={`${l.name} efficiency`} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
