import {
  attendanceSummary, downtimeMinutes, employeePerformance, factoryEffectiveness, groupBy, plannedMinutes, productionSummary, truckSummary,
} from "./calculations";
import { dayOf, daysInRange, eachDay, fmtDateTime, fmtDay, fmtDuration, inRange, monthKey, weekKey, type DateRange, type RangePreset } from "./dates";
import type { ReportDoc } from "./export";
import { fmtNum, fmtPct } from "./format";
import { THRESHOLDS } from "./rules";
import type { Dataset } from "./types";
import { tr } from "./i18n";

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
  const deptName = department === "all" ? tr("All departments") : dept.get(department)?.name ?? "";
  const isDemo = [...production, ...tx, ...att].some((r) => r.is_demo);
  const meta = REPORTS.find((r) => r.kind === kind)!;
  const base = { title: tr(meta.title), subtitle: `${period} · ${deptName}`, isDemo };

  const prodSummary = [
    { label: tr("Target"), value: fmtNum(prod.target) }, { label: tr("Manufactured"), value: fmtNum(prod.actual) },
    { label: tr("Rejected"), value: `${fmtNum(prod.rejected)} (${fmtPct(prod.rejectionRate)})` }, { label: tr("Accepted"), value: fmtNum(prod.accepted) },
    { label: tr("Production efficiency"), value: fmtPct(prod.efficiency) },
  ];
  const productionTable = {
    title: tr("Production runs"),
    rows: [...production].sort((a, b) => a.production_date.localeCompare(b.production_date)),
    columns: [
      { header: tr("Date"), value: (r: typeof production[number]) => r.production_date },
      { header: tr("Line"), value: (r: typeof production[number]) => line.get(r.line_id)?.code },
      { header: tr("Shift"), value: (r: typeof production[number]) => shift.get(r.shift_id)?.name },
      { header: tr("Bottle model"), value: (r: typeof production[number]) => bottle.get(r.bottle_type_id)?.name },
      { header: tr("Target"), value: (r: typeof production[number]) => r.target_qty },
      { header: tr("Actual"), value: (r: typeof production[number]) => r.actual_qty },
      { header: tr("Rejected"), value: (r: typeof production[number]) => r.rejected_qty },
      { header: tr("Accepted"), value: (r: typeof production[number]) => r.accepted_qty },
      { header: tr("Efficiency %"), value: (r: typeof production[number]) => r.efficiency_pct },
    ],
  };
  const truckTable = {
    title: tr("Truck movements"),
    rows: [...tx].sort((a, b) => a.arrived_at.localeCompare(b.arrived_at)),
    columns: [
      { header: tr("Truck"), value: (t: typeof tx[number]) => truck.get(t.truck_id)?.registration_no },
      { header: tr("Driver"), value: (t: typeof tx[number]) => t.driver_name },
      { header: tr("Phone"), value: (t: typeof tx[number]) => t.driver_phone },
      { header: tr("Operation"), value: (t: typeof tx[number]) => t.operation },
      { header: tr("Cargo"), value: (t: typeof tx[number]) => (t.cargo === "bottles" ? bottle.get(t.bottle_type_id ?? "")?.name : t.material_description ?? t.cargo) },
      { header: tr("Quantity"), value: (t: typeof tx[number]) => t.quantity },
      { header: tr("Arrived"), value: (t: typeof tx[number]) => fmtDateTime(t.arrived_at) },
      { header: tr("Exited"), value: (t: typeof tx[number]) => fmtDateTime(t.exited_at) },
      { header: tr("Waiting (min)"), value: (t: typeof tx[number]) => t.waiting_minutes },
      { header: tr("Turnaround (min)"), value: (t: typeof tx[number]) => t.turnaround_minutes },
      { header: tr("Status"), value: (t: typeof tx[number]) => t.status },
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
        { header: tr("Period"), value: (r: R) => r.k }, { header: tr("Target"), value: (r: R) => r.p.target }, { header: tr("Actual"), value: (r: R) => r.p.actual },
        { header: tr("Accepted"), value: (r: R) => r.p.accepted }, { header: tr("Rejection %"), value: (r: R) => r.p.rejectionRate },
        { header: tr("Efficiency %"), value: (r: R) => r.p.efficiency }, { header: tr("Downtime (min)"), value: (r: R) => Math.round(r.dm) },
        { header: tr("Effectiveness %"), value: (r: R) => r.e.overall }, { header: tr("Productivity %"), value: (r: R) => Math.round(r.prodty * 10) / 10 },
        { header: tr("Attendance %"), value: (r: R) => r.a.rate },
      ],
    };
  };

  switch (kind) {
    case "daily":
      return { ...base, summary: [
        ...prodSummary, { label: tr("Factory effectiveness"), value: fmtPct(eff.overall) },
        { label: tr("Trucks arrived / completed"), value: `${trucks.arrivals} / ${trucks.completed}` },
        { label: tr("Bottles loaded / unloaded"), value: `${fmtNum(trucks.bottlesLoaded)} / ${fmtNum(trucks.bottlesUnloaded)}` },
        { label: tr("Avg truck turnaround"), value: fmtDuration(trucks.avgTurnaround) },
        { label: tr("Employees present"), value: `${attS.present} (${fmtPct(attS.rate)})` }, { label: tr("Overtime hours"), value: attS.overtimeHours.toFixed(1) },
        { label: tr("Machine downtime"), value: fmtDuration(downMin) },
      ], tables: [productionTable, truckTable, {
        title: tr("Machine downtime"), rows: down,
        columns: [
          { header: tr("Machine"), value: (x: typeof down[number]) => machine.get(x.machine_id)?.name },
          { header: tr("Stopped"), value: (x: typeof down[number]) => fmtDateTime(x.started_at) },
          { header: tr("Restarted"), value: (x: typeof down[number]) => fmtDateTime(x.ended_at) },
          { header: tr("Minutes"), value: (x: typeof down[number]) => Math.round(downtimeMinutes(x, now)) },
          { header: tr("Type"), value: (x: typeof down[number]) => x.kind }, { header: tr("Reason"), value: (x: typeof down[number]) => x.reason },
        ],
      }] };
    case "weekly-production": {
      const byLine = Array.from(groupBy(production, (p) => p.line_id)).map(([id, rs]) => ({ id, name: line.get(id)?.name ?? "", ...productionSummary(rs) }));
      type L = typeof byLine[number];
      return { ...base, summary: prodSummary, tables: [bucketed(weekKey, "By week (week starting)"), {
        title: tr("By production line"), rows: byLine,
        columns: [{ header: tr("Line"), value: (r: L) => r.name }, { header: tr("Target"), value: (r: L) => r.target }, { header: tr("Actual"), value: (r: L) => r.actual },
          { header: tr("Accepted"), value: (r: L) => r.accepted }, { header: tr("Rejection %"), value: (r: L) => r.rejectionRate }, { header: tr("Efficiency %"), value: (r: L) => r.efficiency }],
      }, productionTable] };
    }
    case "monthly-performance":
      return { ...base, summary: [...prodSummary, { label: tr("Availability"), value: fmtPct(eff.availability) }, { label: tr("Performance"), value: fmtPct(eff.performance) },
        { label: tr("Quality"), value: fmtPct(eff.quality) }, { label: tr("Factory effectiveness"), value: fmtPct(eff.overall) },
        { label: tr("Loading efficiency (SLA)"), value: fmtPct(trucks.slaCompliance) }, { label: tr("Attendance rate"), value: fmtPct(attS.rate) }],
        tables: [bucketed(monthKey, "By month"), bucketed((x) => x, "By day")] };
    case "trucks":
      return { ...base, summary: [
        { label: tr("Trucks arrived"), value: String(trucks.arrivals) }, { label: tr("Completed"), value: String(trucks.completed) },
        { label: tr("Loading / unloading trips"), value: `${trucks.loadingTrips} / ${trucks.unloadingTrips}` },
        { label: tr("Bottles loaded"), value: fmtNum(trucks.bottlesLoaded) }, { label: tr("Bottles unloaded"), value: fmtNum(trucks.bottlesUnloaded) },
        { label: tr("Total transported"), value: fmtNum(trucks.totalTransported) }, { label: tr("Avg waiting"), value: fmtDuration(trucks.avgWait) },
        { label: tr("Avg turnaround"), value: fmtDuration(trucks.avgTurnaround) }, { label: `Within ${THRESHOLDS.truckSlaMinutes}-min SLA`, value: fmtPct(trucks.slaCompliance) },
      ], tables: [truckTable] };
    case "attendance": {
      const rows = Array.from(groupBy(att, (a) => a.employee_id)).map(([id, as]) => ({ id, e: emp.get(id)!, s: attendanceSummary(as) })).filter((r) => r.e)
        .sort((a, b) => a.e.full_name.localeCompare(b.e.full_name));
      type A = typeof rows[number];
      return { ...base, summary: [
        { label: tr("Attendance rate"), value: fmtPct(attS.rate) }, { label: tr("Present"), value: String(attS.present) }, { label: tr("Late"), value: String(attS.late) },
        { label: tr("Absent"), value: String(attS.absent) }, { label: tr("On leave"), value: String(attS.leave) },
        { label: tr("Hours worked"), value: attS.workedHours.toFixed(1) }, { label: tr("Overtime hours"), value: attS.overtimeHours.toFixed(1) },
      ], tables: [{ title: tr("By employee"), rows, columns: [
        { header: tr("ID"), value: (r: A) => r.e.employee_code }, { header: tr("Name"), value: (r: A) => r.e.full_name },
        { header: tr("Department"), value: (r: A) => dept.get(r.e.department_id ?? "")?.name }, { header: tr("Present"), value: (r: A) => r.s.present },
        { header: tr("Late"), value: (r: A) => r.s.late }, { header: tr("Absent"), value: (r: A) => r.s.absent }, { header: tr("Leave"), value: (r: A) => r.s.leave },
        { header: tr("Attendance %"), value: (r: A) => r.s.rate }, { header: tr("Hours"), value: (r: A) => r.s.workedHours }, { header: tr("Overtime"), value: (r: A) => r.s.overtimeHours },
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
      return { ...base, summary: [...prodSummary, { label: tr("Factory effectiveness"), value: fmtPct(eff.overall) }, { label: tr("Attendance rate"), value: fmtPct(attS.rate) }],
        tables: [{ title: tr("Department efficiency"), rows, columns: [
          { header: tr("Department"), value: (r: D) => r.name }, { header: tr("Headcount"), value: (r: D) => r.headcount },
          { header: tr("Attendance %"), value: (r: D) => r.s.rate }, { header: tr("Productivity %"), value: (r: D) => r.productivity },
          { header: tr("Avg performance score"), value: (r: D) => r.score }, { header: tr("Overtime h"), value: (r: D) => r.s.overtimeHours },
        ] }] };
    }
  }
}
