import { describe, expect, it } from "vitest";
import {
  attendanceSummary, computeAttendance, computeProduction, computeTruck, deriveTruckStatus, employeePerformance,
  factoryEffectiveness, productionSummary, truckSummary,
} from "@/lib/calculations";
import { generateDemoData } from "@/lib/demo-data";
import { toCsv } from "@/lib/export";
import type { Employee } from "@/lib/types";

const prod = (target: number, actual: number, rejected: number) =>
  computeProduction({ id: "p", production_date: "2026-12-01", bottle_type_id: "b", line_id: "l", shift_id: "s",
    start_time: null, end_time: null, target_qty: target, actual_qty: actual, rejected_qty: rejected, is_closed: true });

describe("production formulas", () => {
  it("Accepted = Total − Rejected, Efficiency = Actual / Target × 100", () => {
    const r = prod(10000, 9000, 900);
    expect(r.accepted_qty).toBe(8100);
    expect(r.efficiency_pct).toBe(90);
    expect(r.rejection_pct).toBe(10);
  });
  it("rejects impossible input", () => {
    expect(() => prod(100, 10, 20)).toThrow();
    expect(() => prod(0, 10, 0)).toThrow();
  });
  it("aggregates", () => {
    const s = productionSummary([prod(1000, 1100, 50), prod(1000, 900, 50)]);
    expect(s).toMatchObject({ target: 2000, actual: 2000, accepted: 1900, efficiency: 100, rejectionRate: 5 });
  });
});

describe("truck lifecycle", () => {
  const base = { id: "t", truck_id: "k", driver_name: "D", driver_phone: null, operation: "loading" as const,
    cargo: "bottles" as const, bottle_type_id: "b", material_description: null, quantity: 5000, order_id: null,
    arrived_at: "2026-12-01T08:00:00Z", gate_in_at: null, service_start_at: null, service_end_at: null, exited_at: null };
  it("derives Arrived → Waiting → Loading → Completed → Exited", () => {
    expect(deriveTruckStatus(base)).toBe("arrived");
    expect(deriveTruckStatus({ ...base, gate_in_at: "x" })).toBe("waiting");
    expect(deriveTruckStatus({ ...base, gate_in_at: "x", service_start_at: "x" })).toBe("in_service");
    expect(deriveTruckStatus({ ...base, service_start_at: "x", service_end_at: "x" })).toBe("completed");
    expect(deriveTruckStatus({ ...base, service_end_at: "x", exited_at: "x" })).toBe("exited");
  });
  it("computes waiting / service / turnaround minutes", () => {
    const t = computeTruck({ ...base, gate_in_at: "2026-12-01T08:05:00Z", service_start_at: "2026-12-01T08:30:00Z",
      service_end_at: "2026-12-01T09:10:00Z", exited_at: "2026-12-01T09:30:00Z" });
    expect([t.waiting_minutes, t.service_minutes, t.turnaround_minutes]).toEqual([30, 40, 90]);
    const s = truckSummary([t], 90);
    expect(s).toMatchObject({ bottlesLoaded: 5000, avgTurnaround: 90, slaCompliance: 100, completed: 1, inside: 0 });
  });
});

describe("attendance & effectiveness", () => {
  it("computes overtime beyond standard hours", () => {
    const a = computeAttendance({ id: "a", employee_id: "e", work_date: "2026-12-01", status: "present",
      check_in: "2026-12-01T06:00:00Z", check_out: "2026-12-01T16:00:00Z", standard_hours: 8 });
    expect([a.worked_hours, a.overtime_hours]).toEqual([10, 2]);
    expect(attendanceSummary([a]).rate).toBe(100);
  });
  it("OEE caps performance at 100 %", () => {
    const e = factoryEffectiveness(productionSummary([prod(1000, 1200, 60)]), 144, 1440);
    expect(e).toEqual({ availability: 90, performance: 100, quality: 95, overall: 85.5 });
  });
});

describe("fair performance", () => {
  const emp = (id: string, target: number, line: string): Employee => ({ id, employee_code: id, full_name: id, phone: null,
    department_id: "d", job_role: "r", shift_id: null, line_id: line, daily_target: target, hire_date: null, is_active: true });
  const log = (employee_id: string, assigned: number, completed: number, i: number) => ({ id: `${employee_id}${i}`, employee_id,
    work_date: `2026-11-0${i}`, task: "t", assigned_units: assigned, completed_units: completed, quality_issues: 0,
    completion_pct: (completed / assigned) * 100 });
  it("ranks by completion of OWN assignment, not raw units", () => {
    const rows = employeePerformance(
      [emp("loader", 6, "a"), emp("operator", 2500, "b")],
      [1, 2, 3].flatMap((i) => [log("loader", 6, 6, i), log("operator", 2500, 2000, i)]), []);
    expect(rows[0].employee.id).toBe("loader"); // 100 % of 6 trucks beats 80 % of 2500 bottles
  });
  it("does not rank people with too little data", () => {
    const rows = employeePerformance([emp("new", 10, "a")], [log("new", 10, 10, 1)], []);
    expect(rows[0].eligible).toBe(false);
  });
});

describe("demo data & export", () => {
  it("generates consistent, flagged sample data", () => {
    const d = generateDemoData(new Date("2026-12-02T12:00:00"));
    expect(d.production.length).toBeGreaterThan(400);
    expect(d.production.every((p) => p.is_demo && p.accepted_qty === p.actual_qty - p.rejected_qty)).toBe(true);
    expect(d.truckTx.every((t) => !t.exited_at || t.service_end_at)).toBe(true);
  });
  it("neutralises CSV formula injection", () => {
    const csv = toCsv({ title: "T", subtitle: "S", summary: [], isDemo: false,
      tables: [{ title: "x", columns: [{ header: "h", value: (r: string) => r }], rows: ["=HYPERLINK(1)"] }] });
    expect(csv).toContain("'=HYPERLINK(1)");
  });
});
