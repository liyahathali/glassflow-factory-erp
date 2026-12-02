/**
 * Factory calculations.
 *
 * Every per-row formula here is the TypeScript twin of a GENERATED column in
 * supabase/migrations/…_core_schema.sql, and every aggregate matches a view in
 * …_analytics_views.sql. Unit tests in tests/calculations.test.ts lock them down.
 */
import type {
  Attendance, Dataset, Employee, MachineDowntime, ProductionRecord, TruckStatus,
  TruckTransaction, WorkLog,
} from "./types";

const round = (n: number, dp = 2) => {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
};
const minutesBetween = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 60000;
export const pct = (num: number, den: number, dp = 1) => (den > 0 ? round((num / den) * 100, dp) : 0);
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

// ── Row-level (mirror of generated columns) ─────────────────────────────

/** Accepted = Actual − Rejected; Efficiency = Actual / Target × 100 */
export function computeProduction<T extends Omit<ProductionRecord, "accepted_qty" | "efficiency_pct" | "rejection_pct">>(
  r: T,
): T & Pick<ProductionRecord, "accepted_qty" | "efficiency_pct" | "rejection_pct"> {
  if (r.rejected_qty > r.actual_qty) throw new Error("Rejected quantity cannot exceed actual production");
  if (r.target_qty <= 0) throw new Error("Target quantity must be greater than zero");
  return {
    ...r,
    accepted_qty: r.actual_qty - r.rejected_qty,
    efficiency_pct: round((r.actual_qty * 100) / r.target_qty, 2),
    rejection_pct: r.actual_qty > 0 ? round((r.rejected_qty * 100) / r.actual_qty, 2) : 0,
  };
}

export function deriveTruckStatus(t: Pick<TruckTransaction, "gate_in_at" | "service_start_at" | "service_end_at" | "exited_at">): TruckStatus {
  if (t.exited_at) return "exited";
  if (t.service_end_at) return "completed";
  if (t.service_start_at) return "in_service";
  if (t.gate_in_at) return "waiting";
  return "arrived";
}

export function computeTruck<T extends Omit<TruckTransaction, "status" | "waiting_minutes" | "service_minutes" | "turnaround_minutes">>(
  t: T,
): T & Pick<TruckTransaction, "status" | "waiting_minutes" | "service_minutes" | "turnaround_minutes"> {
  return {
    ...t,
    status: deriveTruckStatus(t),
    waiting_minutes: t.service_start_at ? round(minutesBetween(t.arrived_at, t.service_start_at), 1) : null,
    service_minutes:
      t.service_start_at && t.service_end_at ? round(minutesBetween(t.service_start_at, t.service_end_at), 1) : null,
    turnaround_minutes: t.exited_at ? round(minutesBetween(t.arrived_at, t.exited_at), 1) : null,
  };
}

export function computeAttendance<T extends Omit<Attendance, "worked_hours" | "overtime_hours">>(
  a: T,
): T & Pick<Attendance, "worked_hours" | "overtime_hours"> {
  if (!a.check_in || !a.check_out || new Date(a.check_out) <= new Date(a.check_in)) {
    return { ...a, worked_hours: 0, overtime_hours: 0 };
  }
  const worked = round(minutesBetween(a.check_in, a.check_out) / 60, 2);
  return { ...a, worked_hours: worked, overtime_hours: round(Math.max(worked - a.standard_hours, 0), 2) };
}

export function computeDowntime<T extends Omit<MachineDowntime, "duration_minutes">>(d: T): T & Pick<MachineDowntime, "duration_minutes"> {
  return {
    ...d,
    duration_minutes: d.ended_at && new Date(d.ended_at) > new Date(d.started_at) ? round(minutesBetween(d.started_at, d.ended_at), 1) : null,
  };
}

export function computeWorkLog<T extends Omit<WorkLog, "completion_pct">>(w: T): T & Pick<WorkLog, "completion_pct"> {
  return { ...w, completion_pct: w.assigned_units > 0 ? round((w.completed_units * 100) / w.assigned_units, 2) : 0 };
}

/** Minutes a downtime event has cost so far (ongoing events count up to `now`). */
export const downtimeMinutes = (d: MachineDowntime, now = new Date()) =>
  d.duration_minutes ?? Math.max(0, minutesBetween(d.started_at, now.toISOString()));

// ── Aggregates ──────────────────────────────────────────────────────────

export interface ProductionSummary {
  target: number; actual: number; rejected: number; accepted: number;
  efficiency: number; rejectionRate: number; runs: number;
}
export function productionSummary(records: ProductionRecord[]): ProductionSummary {
  const target = records.reduce((s, r) => s + r.target_qty, 0);
  const actual = records.reduce((s, r) => s + r.actual_qty, 0);
  const rejected = records.reduce((s, r) => s + r.rejected_qty, 0);
  return {
    target, actual, rejected, accepted: actual - rejected,
    efficiency: pct(actual, target), rejectionRate: pct(rejected, actual), runs: records.length,
  };
}

export interface TruckSummary {
  arrivals: number; inside: number; completed: number;
  loadingTrips: number; unloadingTrips: number;
  bottlesLoaded: number; bottlesUnloaded: number; totalTransported: number;
  avgWait: number; avgService: number; avgTurnaround: number;
  /** % of finished trucks turned around within the SLA */
  slaCompliance: number;
  /** finished ÷ arrived */
  completionRate: number;
  byStatus: Record<TruckStatus, number>;
}
export function truckSummary(txs: TruckTransaction[], slaMinutes = 90): TruckSummary {
  const done = txs.filter((t) => t.status === "completed" || t.status === "exited");
  const byStatus: Record<TruckStatus, number> = { arrived: 0, waiting: 0, in_service: 0, completed: 0, exited: 0 };
  txs.forEach((t) => (byStatus[t.status] += 1));
  const bottles = (op: "loading" | "unloading") =>
    done.filter((t) => t.operation === op && t.cargo === "bottles").reduce((s, t) => s + t.quantity, 0);
  const turned = txs.filter((t) => t.turnaround_minutes != null);
  return {
    arrivals: txs.length,
    inside: txs.filter((t) => t.status !== "exited").length,
    completed: done.length,
    loadingTrips: txs.filter((t) => t.operation === "loading").length,
    unloadingTrips: txs.filter((t) => t.operation === "unloading").length,
    bottlesLoaded: bottles("loading"),
    bottlesUnloaded: bottles("unloading"),
    totalTransported: done.reduce((s, t) => s + t.quantity, 0),
    avgWait: round(avg(txs.filter((t) => t.waiting_minutes != null).map((t) => t.waiting_minutes!)), 1),
    avgService: round(avg(txs.filter((t) => t.service_minutes != null).map((t) => t.service_minutes!)), 1),
    avgTurnaround: round(avg(turned.map((t) => t.turnaround_minutes!)), 1),
    slaCompliance: pct(turned.filter((t) => t.turnaround_minutes! <= slaMinutes).length, turned.length),
    completionRate: pct(done.length, txs.length),
    byStatus,
  };
}

export interface AttendanceSummary {
  scheduled: number; present: number; late: number; halfDay: number; absent: number; leave: number;
  rate: number; workedHours: number; overtimeHours: number;
}
export function attendanceSummary(rows: Attendance[]): AttendanceSummary {
  const c = (s: Attendance["status"]) => rows.filter((r) => r.status === s).length;
  const present = c("present") + c("late") + c("half_day");
  return {
    scheduled: rows.length, present, late: c("late"), halfDay: c("half_day"), absent: c("absent"), leave: c("leave"),
    rate: pct(present, rows.length),
    workedHours: round(rows.reduce((s, r) => s + r.worked_hours, 0), 1),
    overtimeHours: round(rows.reduce((s, r) => s + r.overtime_hours, 0), 1),
  };
}

export interface Effectiveness { availability: number; performance: number; quality: number; overall: number }
/**
 * OEE-style factory effectiveness = Availability × Performance × Quality.
 * Performance is capped at 100 % so over-production can't hide downtime or scrap.
 */
export function factoryEffectiveness(p: ProductionSummary, downtimeMin: number, plannedMin: number): Effectiveness {
  if (p.target === 0 || plannedMin <= 0) return { availability: 0, performance: 0, quality: 0, overall: 0 };
  const availability = Math.max(0, 1 - downtimeMin / plannedMin);
  const performance = Math.min(p.actual / p.target, 1);
  const quality = p.actual > 0 ? p.accepted / p.actual : 0;
  return {
    availability: round(availability * 100, 1),
    performance: round(performance * 100, 1),
    quality: round(quality * 100, 1),
    overall: round(availability * performance * quality * 100, 1),
  };
}

// ── Fair employee performance ───────────────────────────────────────────

export interface PerformanceRow {
  employee: Employee;
  daysLogged: number;
  output: number;      // completion vs OWN assigned target (0–100)
  quality: number;     // fewer quality issues per day → higher
  reliability: number; // attendance & punctuality
  team: number;        // average completion of the person's line/department team
  score: number;
  eligible: boolean;   // enough data to be ranked fairly
}

export const PERFORMANCE_WEIGHTS = { output: 0.45, quality: 0.2, reliability: 0.2, team: 0.15 } as const;
export const MIN_DAYS_FOR_RANKING = 3;

/**
 * Scores each person against the work THEY were assigned (their role's daily
 * target), not raw unit counts — so a QC inspector, loader and IS operator can be
 * compared fairly. A team component rewards shared responsibility on a line.
 */
export function employeePerformance(
  employees: Employee[], logs: WorkLog[], attendance: Attendance[],
): PerformanceRow[] {
  const logsBy = groupBy(logs, (l) => l.employee_id);
  const attBy = groupBy(attendance, (a) => a.employee_id);
  const teamKey = (e: Employee) => e.line_id ?? `dept:${e.department_id}`;

  const individual = new Map<string, number>();
  for (const e of employees) {
    const ls = logsBy.get(e.id) ?? [];
    individual.set(e.id, avg(ls.map((l) => Math.min(l.completion_pct, 120))));
  }
  const teamAvg = new Map<string, number>();
  for (const [key, members] of groupBy(employees, teamKey)) {
    const vals = members.filter((m) => (logsBy.get(m.id) ?? []).length).map((m) => individual.get(m.id)!);
    teamAvg.set(key, avg(vals));
  }

  return employees
    .map((e) => {
      const ls = logsBy.get(e.id) ?? [];
      const att = attBy.get(e.id) ?? [];
      const output = Math.min(individual.get(e.id)!, 100); // meeting your own target = 100
      const issuesPerDay = ls.length ? ls.reduce((s, l) => s + l.quality_issues, 0) / ls.length : 0;
      const quality = Math.max(0, 100 - issuesPerDay * 15);
      const credit = att.reduce((s, a) =>
        s + (a.status === "present" ? 1 : a.status === "late" ? 0.8 : a.status === "half_day" ? 0.5 : a.status === "leave" ? 1 : 0), 0);
      const reliability = att.length ? (credit / att.length) * 100 : 0;
      const team = Math.min(teamAvg.get(teamKey(e)) ?? 0, 100);
      const w = PERFORMANCE_WEIGHTS;
      const score = output * w.output + quality * w.quality + reliability * w.reliability + team * w.team;
      return {
        employee: e, daysLogged: ls.length,
        output: round(output, 1), quality: round(quality, 1), reliability: round(reliability, 1),
        team: round(team, 1), score: round(score, 1), eligible: ls.length >= MIN_DAYS_FOR_RANKING,
      };
    })
    .sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score);
}

// ── Grouping helpers ────────────────────────────────────────────────────

export function groupBy<T, K>(xs: T[], key: (x: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const x of xs) {
    const k = key(x);
    const arr = m.get(k);
    if (arr) arr.push(x);
    else m.set(k, [x]);
  }
  return m;
}

/** Total planned production minutes for a set of days (active lines × minutes per line-day). */
export const plannedMinutes = (data: Pick<Dataset, "lines">, days: number, perLineDay = 1440) =>
  data.lines.filter((l) => l.is_active).length * perLineDay * days;
