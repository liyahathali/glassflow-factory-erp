import {
  attendanceSummary, downtimeMinutes, employeePerformance, factoryEffectiveness, groupBy, plannedMinutes, productionSummary, truckSummary,
} from "./calculations";
import { dayOf, daysInRange, eachDay, fmtDateTime, fmtDay, fmtDuration, inRange, monthKey, weekKey, type DateRange, type RangePreset } from "./dates";
import type { ReportDoc } from "./export";
import { fmtNum, fmtPct } from "./format";
import { THRESHOLDS } from "./rules";
import type { Dataset } from "./types";

export type ReportKind = "daily" | "weekly-production" | "monthly-performance" | "trucks" | "attendance" | "department";

export const REPORTS: { kind: ReportKind; title: string; description: string; preset: RangePreset }[] = [
  { kind: "daily", title: "Daily factory report", description: "Production, trucks, workforce and alerts for one day", preset: "today" },
  { kind: "weekly-production", title: "Weekly production report", description: "Line, shift and model output by week", preset: "30d" },
  { kind: "monthly-performance", title: "Monthly performance report", description: "Effectiveness, quality and productivity by month", preset: "month" },
  { kind: "trucks", title: "Truck movement report", description: "Every truck trip with waiting and turnaround times", preset: "7d" },
  { kind: "attendance", title: "Employee attendance report", description: "Attendance, hours and overtime per employee", preset: "30d" },
  { kind: "department", title: "Department-wise efficiency report", description: "Workforce, attendance and productivity by department", preset: "30d" },
];

export function buildReport(kind: ReportKind, d: Dataset, range: DateRange, department: string, now = new Date()): ReportDoc {
  const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));
  const emp = byId(d.employees), line = byId(d.lines), shift = byId(d.shifts), bottle = byId(d.bottleTypes), truck = byId(d.trucks), dept = byId(d.departments), machine = byId(d.machines);
  const deptOk = (id: string | null | undefined) => department === "all" || id === department;

  const production = d.production.filter((p) => inRange(p.production_date, range) && deptOk(line.get(p.line_id)?.department_id));
  const tx = d.truckTx.filter((t) => inRange(dayOf(t.arrived_at), range));
  const att = d.attendance.filter((a) => inRange(a.work_date, range) && deptOk(emp.get(a.employee_id)?.department_id));
  const logs = d.workLogs.filter((w) => inRange(w.work_date, range) && deptOk(emp.get(w.employee_id)?.department_id));
  const down = d.downtime.filter((x) => inRange(dayOf(x.started_at), range));
  const prod = productionSummary(production);
  const trucks = truckSummary(tx, THRESHOLDS.truckSlaMinutes);
  const attS = attendanceSummary(att);
  const downMin = down.reduce((s, x) => s + downtimeMinutes(x, now), 0);
  const eff = factoryEffectiveness(prod, downMin, plannedMinutes(d, daysInRange(range)));
  const period = range.from === range.to ? fmtDay(range.from) : `${fmtDay(range.from)} – ${fmtDay(range.to)}`;
  const deptName = department === "all" ? "All departments" : dept.get(department)?.name ?? "";
  const isDemo = [...production, ...tx, ...att].some((r) => r.is_demo);
  const meta = REPORTS.find((r) => r.kind === kind)!;
  const base = { title: meta.title, subtitle: `${period} · ${deptName}`, isDemo };

  const prodSummary = [
    { label: "Target", value: fmtNum(prod.target) }, { label: "Manufactured", value: fmtNum(prod.actual) },
    { label: "Rejected", value: `${fmtNum(prod.rejected)} (${fmtPct(prod.rejectionRate)})` }, { label: "Accepted", value: fmtNum(prod.accepted) },
    { label: "Production efficiency", value: fmtPct(prod.efficiency) },
  ];
  const productionTable = {
    title: "Production runs",
    rows: [...production].sort((a, b) => a.production_date.localeCompare(b.production_date)),
    columns: [
      { header: "Date", value: (r: typeof production[number]) => r.production_date },
      { header: "Line", value: (r: typeof production[number]) => line.get(r.line_id)?.code },
      { header: "Shift", value: (r: typeof production[number]) => shift.get(r.shift_id)?.name },
      { header: "Bottle model", value: (r: typeof production[number]) => bottle.get(r.bottle_type_id)?.name },
      { header: "Target", value: (r: typeof production[number]) => r.target_qty },
      { header: "Actual", value: (r: typeof production[number]) => r.actual_qty },
      { header: "Rejected", value: (r: typeof production[number]) => r.rejected_qty },
      { header: "Accepted", value: (r: typeof production[number]) => r.accepted_qty },
      { header: "Efficiency %", value: (r: typeof production[number]) => r.efficiency_pct },
    ],
  };
  const truckTable = {
    title: "Truck movements",
    rows: [...tx].sort((a, b) => a.arrived_at.localeCompare(b.arrived_at)),
    columns: [
      { header: "Truck", value: (t: typeof tx[number]) => truck.get(t.truck_id)?.registration_no },
      { header: "Driver", value: (t: typeof tx[number]) => t.driver_name },
      { header: "Phone", value: (t: typeof tx[number]) => t.driver_phone },
      { header: "Operation", value: (t: typeof tx[number]) => t.operation },
      { header: "Cargo", value: (t: typeof tx[number]) => (t.cargo === "bottles" ? bottle.get(t.bottle_type_id ?? "")?.name : t.material_description ?? t.cargo) },
      { header: "Quantity", value: (t: typeof tx[number]) => t.quantity },
      { header: "Arrived", value: (t: typeof tx[number]) => fmtDateTime(t.arrived_at) },
      { header: "Exited", value: (t: typeof tx[number]) => fmtDateTime(t.exited_at) },
      { header: "Waiting (min)", value: (t: typeof tx[number]) => t.waiting_minutes },
      { header: "Turnaround (min)", value: (t: typeof tx[number]) => t.turnaround_minutes },
      { header: "Status", value: (t: typeof tx[number]) => t.status },
    ],
  };

  const bucketed = (keyOf: (day: string) => string, title: string) => {
    const keys = Array.from(new Set(eachDay(range).map(keyOf)));
    const pBy = groupBy(production, (p) => keyOf(p.production_date));
    const dBy = groupBy(down, (x) => keyOf(dayOf(x.started_at)));
    const lBy = groupBy(logs, (w) => keyOf(w.work_date));
    const aBy = groupBy(att, (a) => keyOf(a.work_date));
    const days = new Map<string, number>();
    eachDay(range).forEach((x) => days.set(keyOf(x), (days.get(keyOf(x)) ?? 0) + 1));
    const rows = keys.map((k) => {
      const p = productionSummary(pBy.get(k) ?? []);
      const dm = (dBy.get(k) ?? []).reduce((s, x) => s + downtimeMinutes(x, now), 0);
      const e = factoryEffectiveness(p, dm, plannedMinutes(d, days.get(k) ?? 1));
      const ls = lBy.get(k) ?? [];
      return { id: k, k, p, e, dm, prodty: ls.length ? ls.reduce((s, l) => s + Math.min(l.completion_pct, 120), 0) / ls.length : 0, a: attendanceSummary(aBy.get(k) ?? []) };
    });
    type R = typeof rows[number];
    return {
      title, rows,
      columns: [
        { header: "Period", value: (r: R) => r.k }, { header: "Target", value: (r: R) => r.p.target }, { header: "Actual", value: (r: R) => r.p.actual },
        { header: "Accepted", value: (r: R) => r.p.accepted }, { header: "Rejection %", value: (r: R) => r.p.rejectionRate },
        { header: "Efficiency %", value: (r: R) => r.p.efficiency }, { header: "Downtime (min)", value: (r: R) => Math.round(r.dm) },
        { header: "Effectiveness %", value: (r: R) => r.e.overall }, { header: "Productivity %", value: (r: R) => Math.round(r.prodty * 10) / 10 },
        { header: "Attendance %", value: (r: R) => r.a.rate },
      ],
    };
  };

  switch (kind) {
    case "daily":
      return { ...base, summary: [
        ...prodSummary, { label: "Factory effectiveness", value: fmtPct(eff.overall) },
        { label: "Trucks arrived / completed", value: `${trucks.arrivals} / ${trucks.completed}` },
        { label: "Bottles loaded / unloaded", value: `${fmtNum(trucks.bottlesLoaded)} / ${fmtNum(trucks.bottlesUnloaded)}` },
        { label: "Avg truck turnaround", value: fmtDuration(trucks.avgTurnaround) },
        { label: "Employees present", value: `${attS.present} (${fmtPct(attS.rate)})` }, { label: "Overtime hours", value: attS.overtimeHours.toFixed(1) },
        { label: "Machine downtime", value: fmtDuration(downMin) },
      ], tables: [productionTable, truckTable, {
        title: "Machine downtime", rows: down,
        columns: [
          { header: "Machine", value: (x: typeof down[number]) => machine.get(x.machine_id)?.name },
          { header: "Stopped", value: (x: typeof down[number]) => fmtDateTime(x.started_at) },
          { header: "Restarted", value: (x: typeof down[number]) => fmtDateTime(x.ended_at) },
          { header: "Minutes", value: (x: typeof down[number]) => Math.round(downtimeMinutes(x, now)) },
          { header: "Type", value: (x: typeof down[number]) => x.kind }, { header: "Reason", value: (x: typeof down[number]) => x.reason },
        ],
      }] };
    case "weekly-production": {
      const byLine = Array.from(groupBy(production, (p) => p.line_id)).map(([id, rs]) => ({ id, name: line.get(id)?.name ?? "", ...productionSummary(rs) }));
      type L = typeof byLine[number];
      return { ...base, summary: prodSummary, tables: [bucketed(weekKey, "By week (week starting)"), {
        title: "By production line", rows: byLine,
        columns: [{ header: "Line", value: (r: L) => r.name }, { header: "Target", value: (r: L) => r.target }, { header: "Actual", value: (r: L) => r.actual },
          { header: "Accepted", value: (r: L) => r.accepted }, { header: "Rejection %", value: (r: L) => r.rejectionRate }, { header: "Efficiency %", value: (r: L) => r.efficiency }],
      }, productionTable] };
    }
    case "monthly-performance":
      return { ...base, summary: [...prodSummary, { label: "Availability", value: fmtPct(eff.availability) }, { label: "Performance", value: fmtPct(eff.performance) },
        { label: "Quality", value: fmtPct(eff.quality) }, { label: "Factory effectiveness", value: fmtPct(eff.overall) },
        { label: "Loading efficiency (SLA)", value: fmtPct(trucks.slaCompliance) }, { label: "Attendance rate", value: fmtPct(attS.rate) }],
        tables: [bucketed(monthKey, "By month"), bucketed((x) => x, "By day")] };
    case "trucks":
      return { ...base, summary: [
        { label: "Trucks arrived", value: String(trucks.arrivals) }, { label: "Completed", value: String(trucks.completed) },
        { label: "Loading / unloading trips", value: `${trucks.loadingTrips} / ${trucks.unloadingTrips}` },
        { label: "Bottles loaded", value: fmtNum(trucks.bottlesLoaded) }, { label: "Bottles unloaded", value: fmtNum(trucks.bottlesUnloaded) },
        { label: "Total transported", value: fmtNum(trucks.totalTransported) }, { label: "Avg waiting", value: fmtDuration(trucks.avgWait) },
        { label: "Avg turnaround", value: fmtDuration(trucks.avgTurnaround) }, { label: `Within ${THRESHOLDS.truckSlaMinutes}-min SLA`, value: fmtPct(trucks.slaCompliance) },
      ], tables: [truckTable] };
    case "attendance": {
      const rows = Array.from(groupBy(att, (a) => a.employee_id)).map(([id, as]) => ({ id, e: emp.get(id)!, s: attendanceSummary(as) })).filter((r) => r.e)
        .sort((a, b) => a.e.full_name.localeCompare(b.e.full_name));
      type A = typeof rows[number];
      return { ...base, summary: [
        { label: "Attendance rate", value: fmtPct(attS.rate) }, { label: "Present", value: String(attS.present) }, { label: "Late", value: String(attS.late) },
        { label: "Absent", value: String(attS.absent) }, { label: "On leave", value: String(attS.leave) },
        { label: "Hours worked", value: attS.workedHours.toFixed(1) }, { label: "Overtime hours", value: attS.overtimeHours.toFixed(1) },
      ], tables: [{ title: "By employee", rows, columns: [
        { header: "ID", value: (r: A) => r.e.employee_code }, { header: "Name", value: (r: A) => r.e.full_name },
        { header: "Department", value: (r: A) => dept.get(r.e.department_id ?? "")?.name }, { header: "Present", value: (r: A) => r.s.present },
        { header: "Late", value: (r: A) => r.s.late }, { header: "Absent", value: (r: A) => r.s.absent }, { header: "Leave", value: (r: A) => r.s.leave },
        { header: "Attendance %", value: (r: A) => r.s.rate }, { header: "Hours", value: (r: A) => r.s.workedHours }, { header: "Overtime", value: (r: A) => r.s.overtimeHours },
      ] }] };
    }
    case "department": {
      const perf = employeePerformance(d.employees.filter((e) => e.is_active), logs, att);
      const rows = d.departments.filter((x) => deptOk(x.id)).map((x) => {
        const es = d.employees.filter((e) => e.is_active && e.department_id === x.id);
        const s = attendanceSummary(att.filter((a) => emp.get(a.employee_id)?.department_id === x.id));
        const ls = logs.filter((w) => emp.get(w.employee_id)?.department_id === x.id);
        const ps = perf.filter((p) => p.employee.department_id === x.id && p.eligible);
        return { id: x.id, name: x.name, headcount: es.length, s,
          productivity: ls.length ? Math.round((ls.reduce((a, l) => a + Math.min(l.completion_pct, 120), 0) / ls.length) * 10) / 10 : 0,
          score: ps.length ? Math.round((ps.reduce((a, p) => a + p.score, 0) / ps.length) * 10) / 10 : 0 };
      });
      type D = typeof rows[number];
      return { ...base, summary: [...prodSummary, { label: "Factory effectiveness", value: fmtPct(eff.overall) }, { label: "Attendance rate", value: fmtPct(attS.rate) }],
        tables: [{ title: "Department efficiency", rows, columns: [
          { header: "Department", value: (r: D) => r.name }, { header: "Headcount", value: (r: D) => r.headcount },
          { header: "Attendance %", value: (r: D) => r.s.rate }, { header: "Productivity %", value: (r: D) => r.productivity },
          { header: "Avg performance score", value: (r: D) => r.score }, { header: "Overtime h", value: (r: D) => r.s.overtimeHours },
        ] }] };
    }
  }
}
