"use client";
import { useMemo } from "react";
import {
  attendanceSummary, downtimeMinutes, factoryEffectiveness, groupBy, plannedMinutes, productionSummary, truckSummary,
} from "./calculations";
import { dayOf, daysInRange, eachDay, inRange, monthKey, weekKey, type DateRange } from "./dates";
import { THRESHOLDS } from "./rules";
import { useFactory } from "./store";

export type Bucket = "day" | "week" | "month";

/** All KPIs for a date range (+ optional department), recomputed whenever data changes. */
export function useMetrics(range: DateRange, department = "all") {
  const { data, now } = useFactory();
  return useMemo(() => {
    const deptOk = (id: string | null | undefined) => department === "all" || id === department;
    const emp = new Map(data.employees.map((e) => [e.id, e]));
    const lineDept = new Map(data.lines.map((l) => [l.id, l.department_id]));
    const machineLine = new Map(data.machines.map((m) => [m.id, m.line_id]));

    const production = data.production.filter((p) => inRange(p.production_date, range) && deptOk(lineDept.get(p.line_id)));
    const truckTx = data.truckTx.filter((t) => inRange(dayOf(t.arrived_at), range));
    const attendance = data.attendance.filter((a) => inRange(a.work_date, range) && deptOk(emp.get(a.employee_id)?.department_id));
    const workLogs = data.workLogs.filter((w) => inRange(w.work_date, range) && deptOk(emp.get(w.employee_id)?.department_id));
    const downtime = data.downtime.filter((d) => inRange(dayOf(d.started_at), range) && deptOk(lineDept.get(machineLine.get(d.machine_id) ?? "")));
    const employees = data.employees.filter((e) => e.is_active && deptOk(e.department_id));

    const prod = productionSummary(production);
    const trucks = truckSummary(truckTx, THRESHOLDS.truckSlaMinutes);
    const att = attendanceSummary(attendance);
    const downMin = downtime.reduce((s, d) => s + downtimeMinutes(d, now), 0);
    const days = daysInRange(range);
    const eff = factoryEffectiveness(prod, downMin, plannedMinutes(data, days));
    const workCompletion = workLogs.length
      ? Math.round((workLogs.reduce((s, w) => s + Math.min(w.completion_pct, 120), 0) / workLogs.length) * 10) / 10 : 0;

    return { production, truckTx, attendance, workLogs, downtime, employees, prod, trucks, att, downMin, eff, days, workCompletion };
  }, [data, range, department, now]);
}

/** Daily / weekly / monthly series for charts */
export function useSeries(range: DateRange, bucket: Bucket = "day", department = "all") {
  const m = useMetrics(range, department);
  const { data, now } = useFactory();
  return useMemo(() => {
    const keyOf = (day: string) => (bucket === "day" ? day : bucket === "week" ? weekKey(day) : monthKey(day));
    const keys = Array.from(new Set(eachDay(range).map(keyOf)));
    const prodBy = groupBy(m.production, (p) => keyOf(p.production_date));
    const trBy = groupBy(m.truckTx, (t) => keyOf(dayOf(t.arrived_at)));
    const attBy = groupBy(m.attendance, (a) => keyOf(a.work_date));
    const wlBy = groupBy(m.workLogs, (w) => keyOf(w.work_date));
    const dtBy = groupBy(m.downtime, (d) => keyOf(dayOf(d.started_at)));
    const daysPerKey = new Map<string, number>();
    eachDay(range).forEach((d) => daysPerKey.set(keyOf(d), (daysPerKey.get(keyOf(d)) ?? 0) + 1));

    return keys.map((k) => {
      const p = productionSummary(prodBy.get(k) ?? []);
      const t = truckSummary(trBy.get(k) ?? [], THRESHOLDS.truckSlaMinutes);
      const a = attendanceSummary(attBy.get(k) ?? []);
      const wl = wlBy.get(k) ?? [];
      const dt = (dtBy.get(k) ?? []).reduce((s, d) => s + downtimeMinutes(d, now), 0);
      const e = factoryEffectiveness(p, dt, plannedMinutes(data, daysPerKey.get(k) ?? 1));
      return {
        key: k,
        target: p.target, actual: p.actual, accepted: p.accepted, rejected: p.rejected,
        efficiency: p.efficiency, rejectionRate: p.rejectionRate,
        trucks: t.arrivals, loaded: t.bottlesLoaded, unloaded: t.bottlesUnloaded,
        avgTurnaround: t.avgTurnaround, slaCompliance: t.slaCompliance,
        present: a.present, attendanceRate: a.rate, overtime: a.overtimeHours,
        productivity: wl.length ? Math.round((wl.reduce((s, w) => s + Math.min(w.completion_pct, 120), 0) / wl.length) * 10) / 10 : 0,
        downtime: Math.round(dt),
        effectiveness: e.overall, availability: e.availability, performance: e.performance, quality: e.quality,
      };
    });
  }, [m, range, bucket, data, now]);
}
