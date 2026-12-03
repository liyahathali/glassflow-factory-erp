"use client";
import { Award, Clock, Info, LogIn, LogOut, Medal, Plus, Timer, UserCheck, UserX, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, Tooltip, XAxis, YAxis } from "recharts";
import { ChartBox, SERIES, useChartTheme } from "@/components/charts/theme";
import { EmployeeForm, WorkLogForm } from "@/components/employees/forms";
import { DataTable, type Column } from "@/components/ui/data-table";
import { FilterBar, defaultFilters, type Filters } from "@/components/ui/filter-bar";
import { useToast } from "@/components/ui/toast";
import { Badge, Button, Card, Input, PageHeader, Progress, StatCard, Tabs } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { attendanceSummary, employeePerformance, groupBy, MIN_DAYS_FOR_RANKING, PERFORMANCE_WEIGHTS } from "@/lib/calculations";
import { fmtTime, today } from "@/lib/dates";
import { cn, fmtNum, fmtPct } from "@/lib/format";
import { useMetrics } from "@/lib/metrics";
import { can } from "@/lib/rbac";
import { useFactory, useLookups } from "@/lib/store";
import type { Attendance, AttendanceStatus, Employee } from "@/lib/types";
import { tr } from "@/lib/i18n";

const STATUS_TONE: Record<AttendanceStatus, "success" | "warning" | "critical" | "info" | "violet"> = {
  present: "success", late: "warning", half_day: "violet", absent: "critical", leave: "info",
};

export default function EmployeesPage() {
  const { user } = useAuth();
  const { data, save } = useFactory();
  const lk = useLookups();
  const ct = useChartTheme();
  const toast = useToast();
  const [tab, setTab] = useState<"attendance" | "directory" | "leaderboard" | "workforce">("attendance");
  const [filters, setFilters] = useState<Filters>(defaultFilters("30d"));
  const [day, setDay] = useState(today());
  const [editing, setEditing] = useState<Employee | null | "new">(null);
  const [logFor, setLogFor] = useState<Employee | null>(null);
  const m = useMetrics(filters.range, filters.department);
  const canAttend = can(user?.role, "attendance:edit");

  // ── Attendance for the selected day
  const dayEmployees = data.employees.filter((e) => e.is_active && (filters.department === "all" || e.department_id === filters.department));
  const dayAtt = new Map(data.attendance.filter((a) => a.work_date === day).map((a) => [a.employee_id, a]));
  const daySummary = attendanceSummary(dayEmployees.map((e) => dayAtt.get(e.id)).filter(Boolean) as Attendance[]);

  async function mark(e: Employee, patch: Partial<Attendance>) {
    const cur = dayAtt.get(e.id);
    const shift = lk.shift.get(e.shift_id ?? "");
    try {
      await save("attendance", { id: cur?.id, employee_id: e.id, work_date: day, standard_hours: shift?.standard_hours ?? 8,
        status: cur?.status ?? "present", check_in: cur?.check_in ?? null, check_out: cur?.check_out ?? null, ...patch });
    } catch (x) { toast(x instanceof Error ? x.message : "Could not save", "error"); }
  }

  const ranking = useMemo(() => employeePerformance(m.employees, m.workLogs, m.attendance), [m.employees, m.workLogs, m.attendance]);
  const ranked = ranking.filter((r) => r.eligible);

  const deptWorkforce = data.departments.map((d) => {
    const emps = data.employees.filter((e) => e.is_active && e.department_id === d.id);
    const att = m.attendance.filter((a) => lk.employee.get(a.employee_id)?.department_id === d.id);
    const s = attendanceSummary(att);
    return { name: d.code, full: d.name, headcount: emps.length, rate: s.rate, overtime: s.overtimeHours };
  });
  const teams = Array.from(groupBy(m.workLogs.filter((w) => lk.employee.get(w.employee_id)?.line_id), (w) => lk.employee.get(w.employee_id)!.line_id!))
    .map(([lineId, logs]) => ({ name: lk.line.get(lineId)?.code ?? "?", productivity: logs.reduce((s, l) => s + Math.min(l.completion_pct, 120), 0) / logs.length }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const shiftProd = data.shifts.map((s) => ({ name: s.name, value: m.production.filter((p) => p.shift_id === s.id).reduce((x, p) => x + p.accepted_qty, 0) }));

  const dirColumns: Column<Employee>[] = [
    { key: "code", header: "ID", cell: (e) => <span className="font-mono text-xs">{e.employee_code}</span>, sort: (e) => e.employee_code },
    { key: "name", header: "Name", cell: (e) => <span className="font-medium">{e.full_name}</span>, sort: (e) => e.full_name },
    { key: "dept", header: "Department", cell: (e) => lk.dept.get(e.department_id ?? "")?.name, sort: (e) => lk.dept.get(e.department_id ?? "")?.name ?? "" },
    { key: "role", header: "Job role", cell: (e) => e.job_role, hideOnMobile: true },
    { key: "shift", header: "Shift", cell: (e) => lk.shift.get(e.shift_id ?? "")?.name, hideOnMobile: true },
    { key: "line", header: "Line", cell: (e) => lk.line.get(e.line_id ?? "")?.code ?? "—" },
    { key: "target", header: "Daily target", cell: (e) => <span className="kpi-num">{fmtNum(e.daily_target)}</span>, className: "text-right", hideOnMobile: true },
    { key: "st", header: "Status", cell: (e) => <Badge tone={e.is_active ? "success" : "neutral"}>{e.is_active ? "Active" : "Inactive"}</Badge> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title={tr("Employees")} subtitle={tr("Attendance, working hours, overtime and fair, role-adjusted performance")}
        actions={<>
          <FilterBar value={filters} onChange={setFilters} />
          {can(user?.role, "employees:edit") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing("new")}>{tr("Add employee")}</Button>}
        </>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label={tr("Active employees")} value={m.employees.length} icon={<Users className="h-4 w-4" />} tone="steel" />
        <StatCard label={tr("Present today")} value={attendanceSummary(data.attendance.filter((a) => a.work_date === today() && m.employees.some((e) => e.id === a.employee_id))).present} icon={<UserCheck className="h-4 w-4" />} tone="emerald" live />
        <StatCard label={tr("Attendance rate")} value={m.att.rate} format={(n) => `${n.toFixed(1)}%`} icon={<Clock className="h-4 w-4" />} tone="glass" hint={tr("selected period")} />
        <StatCard label={tr("Absences")} value={m.att.absent} icon={<UserX className="h-4 w-4" />} tone="rose" hint={tr("{n} late arrivals", { n: m.att.late })} />
        <StatCard label={tr("Overtime hours")} value={m.att.overtimeHours} format={(n) => `${n.toFixed(0)} h`} icon={<Timer className="h-4 w-4" />} tone="molten" />
        <StatCard label={tr("Team productivity")} value={m.workCompletion} format={(n) => `${n.toFixed(1)}%`} icon={<Award className="h-4 w-4" />} tone="violet" hint={tr("work completed vs assigned")} />
      </div>

      <Tabs value={tab} onChange={setTab} items={[
        { value: "attendance", label: "Attendance" }, { value: "directory", label: "Directory" },
        { value: "leaderboard", label: "Leaderboard" }, { value: "workforce", label: "Workforce" },
      ]} />

      {tab === "attendance" && (
        <Card title={tr("Daily attendance")} subtitle={tr("{p} present · {a} absent · {l} late · {u} not marked", { p: daySummary.present, a: daySummary.absent, l: daySummary.late, u: dayEmployees.length - daySummary.scheduled })}
          action={<Input type="date" aria-label={tr("Attendance date")} className="w-40" value={day} max={today()} onChange={(e) => e.target.value && setDay(e.target.value)} />}>
          <div className="scrollbar-thin -mx-4 overflow-x-auto sm:-mx-5">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-y border-steel-200/80 text-left text-[11px] uppercase tracking-wider text-steel-500 dark:border-white/5">
                <th className="px-4 py-2.5 sm:pl-5">{tr("Employee")}</th><th className="px-4">{tr("Shift")}</th><th className="px-4">{tr("Status")}</th><th className="px-4">{tr("In")}</th><th className="px-4">{tr("Out")}</th><th className="px-4 text-right">{tr("Hours")}</th><th className="px-4 text-right">OT</th><th className="px-4" />
              </tr></thead>
              <tbody>
                {dayEmployees.map((e) => {
                  const a = dayAtt.get(e.id);
                  return (
                    <tr key={e.id} className="border-b border-steel-100 last:border-0 dark:border-white/[0.04]">
                      <td className="px-4 py-2 sm:pl-5"><div className="font-medium">{e.full_name}</div><div className="muted text-xs">{e.employee_code} · {tr(e.job_role)}</div></td>
                      <td className="px-4 text-xs">{tr(lk.shift.get(e.shift_id ?? "")?.name ?? "")}</td>
                      <td className="px-4">
                        {canAttend ? (
                          <div className="flex gap-1">
                            {(["present", "late", "half_day", "absent", "leave"] as AttendanceStatus[]).map((s) => (
                              <button key={s} onClick={() => mark(e, { status: s, ...(s === "absent" || s === "leave" ? { check_in: null, check_out: null } : {}) })}
                                title={tr(s.replace("_", " "))} aria-pressed={a?.status === s}
                                className={cn("h-7 rounded-lg px-2 text-[11px] font-medium capitalize transition", a?.status === s ? "bg-glass-600 text-white" : "bg-steel-100 text-steel-500 hover:bg-steel-200 dark:bg-white/5 dark:hover:bg-white/10")}>
                                {tr({ present: "Present", late: "Late", half_day: "½ Day", absent: "Absent", leave: "Leave" }[s])}
                              </button>
                            ))}
                          </div>
                        ) : a ? <Badge tone={STATUS_TONE[a.status]}>{tr(a.status.replace("_", " "))}</Badge> : <span className="muted text-xs">{tr("Not marked")}</span>}
                      </td>
                      <td className="kpi-num px-4">{a?.check_in ? fmtTime(a.check_in) : canAttend && a && !["absent", "leave"].includes(a.status) ? <Button size="sm" variant="ghost" icon={<LogIn className="h-3.5 w-3.5" />} onClick={() => mark(e, { check_in: new Date().toISOString() })}>{tr("In")}</Button> : "—"}</td>
                      <td className="kpi-num px-4">{a?.check_out ? fmtTime(a.check_out) : canAttend && a?.check_in ? <Button size="sm" variant="ghost" icon={<LogOut className="h-3.5 w-3.5" />} onClick={() => mark(e, { check_out: new Date().toISOString() })}>{tr("Out")}</Button> : "—"}</td>
                      <td className="kpi-num px-4 text-right">{a?.worked_hours ? a.worked_hours.toFixed(1) : "—"}</td>
                      <td className={cn("kpi-num px-4 text-right", (a?.overtime_hours ?? 0) > 0 && "text-molten-500")}>{a?.overtime_hours ? a.overtime_hours.toFixed(1) : "—"}</td>
                      <td className="px-4 text-right">{can(user?.role, "worklogs:edit") && a && !["absent", "leave"].includes(a.status) && <Button size="sm" variant="secondary" onClick={() => setLogFor(e)}>{tr("Log work")}</Button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === "directory" && (
        <Card>
          <DataTable rows={data.employees.filter((e) => filters.department === "all" || e.department_id === filters.department)} columns={dirColumns}
            onRowClick={can(user?.role, "employees:edit") ? (e) => setEditing(e) : undefined}
            search={(e) => `${e.employee_code} ${e.full_name} ${tr(e.job_role)} ${tr(lk.dept.get(e.department_id ?? "")?.name ?? "")}`}
            mobileCard={(e) => <div className="flex justify-between"><div><div className="font-medium">{e.full_name}</div><div className="muted text-xs">{e.employee_code} · {tr(e.job_role)}</div></div><Badge>{lk.dept.get(e.department_id ?? "")?.code}</Badge></div>} />
        </Card>
      )}

      {tab === "leaderboard" && (
        <div className="grid gap-5 xl:grid-cols-3">
          <Card className="xl:col-span-2" title={tr("Performance leaderboard")} subtitle={tr("Scored against each person's own assigned work — not raw production numbers")}>
            {ranked.length === 0 ? <p className="muted py-10 text-center text-sm">{tr("Not enough logged work in this period to rank fairly (minimum {n} days).", { n: MIN_DAYS_FOR_RANKING })}</p> : (
              <ol className="space-y-2">
                {ranked.slice(0, 15).map((r, i) => (
                  <li key={r.employee.id} className="flex items-center gap-3 rounded-xl p-2 hover:bg-steel-100/60 dark:hover:bg-white/[0.03]">
                    <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold",
                      i === 0 ? "bg-amber-400 text-amber-950" : i === 1 ? "bg-steel-300 text-steel-900" : i === 2 ? "bg-orange-400/80 text-orange-950" : "bg-steel-100 text-steel-500 dark:bg-white/5")}>
                      {i < 3 ? <Medal className="h-4 w-4" /> : i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2"><span className="truncate font-medium">{r.employee.full_name}</span><Badge>{lk.dept.get(r.employee.department_id ?? "")?.code}</Badge></div>
                      <div className="muted truncate text-xs">{tr(r.employee.job_role)} · output {r.output.toFixed(0)} · quality {r.quality.toFixed(0)} · reliability {r.reliability.toFixed(0)} · team {r.team.toFixed(0)}</div>
                    </div>
                    <div className="w-28 shrink-0"><div className="kpi-num text-right text-sm font-semibold">{r.score.toFixed(1)}</div><Progress value={r.score} tone="auto" className="mt-1 h-1.5" /></div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
          <Card title={tr("How the score works")}>
            <div className="space-y-3 text-sm">
              <p className="muted flex gap-2"><Info className="mt-0.5 h-4 w-4 shrink-0 text-glass-500" /><span>{tr("A loader moving 6 trucks and an IS operator forming 2,500 bottles are compared by how much of their own assigned work they completed.")}</span></p>
              {([
                ["Output", PERFORMANCE_WEIGHTS.output, "Completed ÷ assigned work, capped at 100 (overshooting can't mask quality issues)"],
                ["Quality", PERFORMANCE_WEIGHTS.quality, "Fewer quality issues per day"],
                ["Reliability", PERFORMANCE_WEIGHTS.reliability, "Attendance & punctuality; approved leave isn't penalised"],
                ["Team", PERFORMANCE_WEIGHTS.team, "Average completion of the person's line or department team"],
              ] as const).map(([k, w, d]) => (
                <div key={k}><div className="flex justify-between font-medium"><span>{k}</span><span className="kpi-num">{w * 100}%</span></div><p className="muted text-xs">{d}</p></div>
              ))}
              <p className="muted text-xs">{tr("People with fewer than {n} logged days aren't ranked, so new joiners aren't judged on one day.", { n: MIN_DAYS_FOR_RANKING })}</p>
            </div>
          </Card>
        </div>
      )}

      {tab === "workforce" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title={tr("Department-wise workforce")} subtitle={tr("Headcount and attendance rate")}>
            <ChartBox height={280}>
              <BarChart data={deptWorkforce}>
                <CartesianGrid stroke={ct.grid} vertical={false} />
                <XAxis dataKey="name" tick={ct.tick} axisLine={false} tickLine={false} />
                <YAxis yAxisId="h" tick={ct.tick} axisLine={false} tickLine={false} width={30} />
                <YAxis yAxisId="r" orientation="right" unit="%" domain={[0, 100]} tick={ct.tick} axisLine={false} tickLine={false} width={40} />
                <Tooltip {...ct.tooltip} labelFormatter={(l) => deptWorkforce.find((d) => d.name === l)?.full ?? l} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="h" dataKey="headcount" name={tr("Headcount")} fill={SERIES[0]} radius={[6, 6, 0, 0]} />
                <Bar yAxisId="r" dataKey="rate" name={tr("Attendance %")} fill={SERIES[2]} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ChartBox>
          </Card>
          <Card title={tr("Accepted production per shift")}>
            <ChartBox height={280}>
              <PieChart>
                <Pie data={shiftProd} dataKey="value" nameKey="name" innerRadius={60} outerRadius={95} paddingAngle={3} stroke="none">
                  {shiftProd.map((_, i) => <Cell key={i} fill={SERIES[i]} />)}
                </Pie>
                <Tooltip {...ct.tooltip} formatter={(v: number) => fmtNum(v)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ChartBox>
          </Card>
          <Card title={tr("Team productivity by line")} subtitle={tr("Average work completed vs assigned")}>
            <ul className="space-y-3">
              {teams.map((t) => <li key={t.name}><div className="mb-1 flex justify-between text-sm"><span>{t.name}</span><span className="kpi-num">{fmtPct(t.productivity)}</span></div><Progress value={t.productivity} tone="auto" /></li>)}
              {teams.length === 0 && <li className="muted py-6 text-center text-sm">{tr("No work logs in this period")}</li>}
            </ul>
          </Card>
          <Card title={tr("Overtime by department")}>
            <ul className="space-y-3">
              {deptWorkforce.filter((d) => d.overtime > 0).sort((a, b) => b.overtime - a.overtime).map((d) => (
                <li key={d.name}><div className="mb-1 flex justify-between text-sm"><span>{d.full}</span><span className="kpi-num">{d.overtime.toFixed(1)} h</span></div>
                  <Progress value={d.overtime} max={Math.max(...deptWorkforce.map((x) => x.overtime), 1)} tone="molten" /></li>
              ))}
              {deptWorkforce.every((d) => d.overtime === 0) && <li className="muted py-6 text-center text-sm">{tr("No overtime recorded")}</li>}
            </ul>
          </Card>
        </div>
      )}

      <EmployeeForm open={editing !== null} employee={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      <WorkLogForm open={!!logFor} employee={logFor} date={day} onClose={() => setLogFor(null)} />
    </div>
  );
}
