"use client";
import { CalendarCheck, Clock, Target, Timer } from "lucide-react";
import { useMemo } from "react";
import { Badge, Card, EmptyState, PageHeader, Progress, StatCard } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { attendanceSummary, employeePerformance } from "@/lib/calculations";
import { fmtDay, fmtTime, inRange, presetRange, today } from "@/lib/dates";
import { fmtNum } from "@/lib/format";
import { useFactory, useLookups } from "@/lib/store";
import { tr } from "@/lib/i18n";

export default function MyWorkPage() {
  const { user } = useAuth();
  const { data } = useFactory();
  const lk = useLookups();
  const me = user?.employee_id ? lk.employee.get(user.employee_id) : undefined;
  const month = useMemo(() => presetRange("30d"), []);

  const att = data.attendance.filter((a) => a.employee_id === me?.id && inRange(a.work_date, month)).sort((a, b) => b.work_date.localeCompare(a.work_date));
  const logs = data.workLogs.filter((w) => w.employee_id === me?.id && inRange(w.work_date, month)).sort((a, b) => b.work_date.localeCompare(a.work_date));
  const todayAtt = att.find((a) => a.work_date === today());
  const s = attendanceSummary(att);
  const perf = useMemo(() => {
    if (!me) return null;
    const team = data.employees.filter((e) => e.department_id === me.department_id && e.is_active);
    const rows = employeePerformance(team, data.workLogs.filter((w) => inRange(w.work_date, month)), data.attendance.filter((a) => inRange(a.work_date, month)));
    const eligible = rows.filter((r) => r.eligible);
    return { mine: rows.find((r) => r.employee.id === me.id), rank: eligible.findIndex((r) => r.employee.id === me.id) + 1, of: eligible.length };
  }, [me, data, month]);

  if (!me) return <Card><EmptyState title={tr("No employee profile linked")} text={tr("Ask an admin to link your login to your employee record.")} /></Card>;

  return (
    <div className="space-y-5">
      <PageHeader title={tr("Hello, {name}", { name: me.full_name.split(" ")[0] })} subtitle={`${me.employee_code} · ${tr(me.job_role)} · ${tr(lk.dept.get(me.department_id ?? "")?.name ?? "")} · ${tr(lk.shift.get(me.shift_id ?? "")?.name ?? "")}${me.line_id ? ` · ${lk.line.get(me.line_id)?.name}` : ""}`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card p-4">
          <div className="text-xs font-medium text-steel-500">{tr("Today")}</div>
          <div className="mt-2">{todayAtt ? <Badge tone={todayAtt.status === "absent" ? "critical" : todayAtt.status === "late" ? "warning" : "success"}>{tr(todayAtt.status.replace("_", " "))}</Badge> : <Badge>{tr("Not marked yet")}</Badge>}</div>
          <div className="muted mt-2 text-xs">In {fmtTime(todayAtt?.check_in ?? null)} · Out {fmtTime(todayAtt?.check_out ?? null)}</div>
        </div>
        <StatCard label={tr("Attendance (30 days)")} value={s.rate} format={(n) => `${n.toFixed(0)}%`} icon={<CalendarCheck className="h-4 w-4" />} tone="emerald" hint={tr("{n} days present", { n: s.present })} />
        <StatCard label={tr("Hours worked")} value={s.workedHours} format={(n) => `${n.toFixed(0)} h`} icon={<Clock className="h-4 w-4" />} tone="glass" />
        <StatCard label={tr("Overtime")} value={s.overtimeHours} format={(n) => `${n.toFixed(1)} h`} icon={<Timer className="h-4 w-4" />} tone="molten" />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title={tr("My performance")} subtitle={tr("Measured against your own assigned work")}>
          {perf?.mine?.eligible ? (
            <div className="space-y-3">
              <div className="flex items-baseline gap-2"><span className="kpi-num text-3xl font-semibold">{perf.mine.score.toFixed(1)}</span><span className="muted text-sm">/ 100</span></div>
              <p className="muted text-sm">{tr("Rank {r} of {n} in your department", { r: perf.rank, n: perf.of })}</p>
              {([["Output", perf.mine.output], ["Quality", perf.mine.quality], ["Reliability", perf.mine.reliability], ["Team", perf.mine.team]] as const).map(([k, v]) => (
                <div key={k}><div className="mb-1 flex justify-between text-xs"><span>{k}</span><span className="kpi-num">{v.toFixed(0)}</span></div><Progress value={v} tone="auto" className="h-1.5" /></div>
              ))}
            </div>
          ) : <p className="muted text-sm">{tr("Your score appears after a few days of logged work.")}</p>}
        </Card>
        <Card className="lg:col-span-2" title={tr("Assigned work")} subtitle={tr("Daily target: {n}", { n: fmtNum(me.daily_target) })}>
          {logs.length === 0 ? <EmptyState icon={<Target className="h-5 w-5" />} title={tr("No work logged yet")} /> : (
            <ul className="space-y-2">
              {logs.slice(0, 12).map((w) => (
                <li key={w.id} className="flex items-center gap-3">
                  <span className="muted w-14 shrink-0 text-xs">{fmtDay(w.work_date)}</span>
                  <div className="min-w-0 flex-1"><div className="truncate text-sm">{w.task}</div><Progress value={w.completion_pct} tone="auto" className="mt-1 h-1.5" /></div>
                  <span className="kpi-num w-28 shrink-0 text-right text-xs">{fmtNum(w.completed_units)} / {fmtNum(w.assigned_units)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <Card title={tr("Attendance history")}>
        <div className="flex flex-wrap gap-1.5">
          {att.slice().reverse().map((a) => (
            <span key={a.id} title={`${a.work_date}: ${a.status}`} className={`grid h-8 w-8 place-items-center rounded-lg text-[10px] font-medium ${a.status === "absent" ? "bg-rose-500/15 text-rose-500" : a.status === "late" ? "bg-amber-500/15 text-amber-500" : a.status === "leave" ? "bg-sky-500/15 text-sky-500" : a.status === "half_day" ? "bg-violet-500/15 text-violet-500" : "bg-emerald-500/15 text-emerald-500"}`}>
              {a.work_date.slice(8)}
            </span>
          ))}
        </div>
      </Card>
    </div>
  );
}
