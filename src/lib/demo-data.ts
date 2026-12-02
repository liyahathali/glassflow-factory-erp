/**
 * ⚠ SAMPLE / DEMO DATA ⚠
 * Generates a deterministic, clearly-flagged (is_demo: true) dataset so the app
 * can be explored before a real database is connected. Nothing here simulates
 * live activity: after generation, data only changes when a user enters it.
 */
import { addMinutes, subDays } from "date-fns";
import {
  computeAttendance, computeDowntime, computeProduction, computeTruck, computeWorkLog,
} from "./calculations";
import { ymd } from "./dates";
import type {
  Attendance, AttendanceStatus, BottleType, Dataset, Department, Employee, MachineDowntime, Machine,
  Order, ProductionLine, ProductionRecord, Shift, Truck, TruckTransaction, WorkLog,
} from "./types";

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HISTORY_DAYS = 35;

export const MASTER = {
  departments: [
    { id: "dep-batch", code: "BATCH", name: "Batch House" },
    { id: "dep-furn", code: "FURN", name: "Furnace" },
    { id: "dep-form", code: "FORM", name: "Forming (IS Machines)" },
    { id: "dep-qc", code: "QC", name: "Quality Control" },
    { id: "dep-pack", code: "PACK", name: "Packing & Warehouse" },
    { id: "dep-log", code: "LOG", name: "Logistics & Dispatch" },
    { id: "dep-maint", code: "MAINT", name: "Maintenance" },
  ] satisfies Department[],
  shifts: [
    { id: "sh-a", name: "A · Morning", start_time: "06:00", end_time: "14:00", standard_hours: 8 },
    { id: "sh-b", name: "B · Afternoon", start_time: "14:00", end_time: "22:00", standard_hours: 8 },
    { id: "sh-c", name: "C · Night", start_time: "22:00", end_time: "06:00", standard_hours: 8 },
  ] satisfies Shift[],
  lines: [
    { id: "ln-1", code: "L1", name: "Line 1 · Beverage", department_id: "dep-form", rated_capacity_hr: 1500, is_active: true },
    { id: "ln-2", code: "L2", name: "Line 2 · Pharma", department_id: "dep-form", rated_capacity_hr: 1100, is_active: true },
    { id: "ln-3", code: "L3", name: "Line 3 · Spirits", department_id: "dep-form", rated_capacity_hr: 900, is_active: true },
    { id: "ln-4", code: "L4", name: "Line 4 · Food Jars", department_id: "dep-form", rated_capacity_hr: 1200, is_active: true },
  ] satisfies ProductionLine[],
  bottleTypes: [
    { id: "bt-1", sku: "BT-200-FL", name: "Soda 200 ml", capacity_ml: 200, glass_color: "Flint", weight_g: 210, is_active: true },
    { id: "bt-2", sku: "BT-330-AM", name: "Beer Longneck 330 ml", capacity_ml: 330, glass_color: "Amber", weight_g: 190, is_active: true },
    { id: "bt-3", sku: "BT-500-FL", name: "Juice 500 ml", capacity_ml: 500, glass_color: "Flint", weight_g: 320, is_active: true },
    { id: "bt-4", sku: "BT-750-GR", name: "Wine Bordeaux 750 ml", capacity_ml: 750, glass_color: "Green", weight_g: 450, is_active: true },
    { id: "bt-5", sku: "BT-100-AM", name: "Pharma Syrup 100 ml", capacity_ml: 100, glass_color: "Amber", weight_g: 120, is_active: true },
    { id: "bt-6", sku: "JR-400-FL", name: "Food Jar 400 ml", capacity_ml: 400, glass_color: "Flint", weight_g: 260, is_active: true },
  ] satisfies BottleType[],
};

const machinesFor = (lines: ProductionLine[]): Machine[] =>
  lines.flatMap((l) => [
    { id: `mc-${l.code}-is`, code: `${l.code}-IS`, name: `IS Machine ${l.code.slice(1)}`, line_id: l.id, is_active: true },
    { id: `mc-${l.code}-lehr`, code: `${l.code}-LEHR`, name: `Annealing Lehr ${l.code.slice(1)}`, line_id: l.id, is_active: true },
  ]);

const FIRST = ["Arun", "Priya", "Karthik", "Divya", "Suresh", "Lakshmi", "Vijay", "Meena", "Ravi", "Anitha", "Ganesh", "Kavya", "Murugan", "Deepa", "Senthil", "Revathi"];
const LAST = ["Kumar", "Raj", "Selvam", "Devi", "Babu", "Rani", "Pandian", "Mohan"];
const ROLE_BY_DEPT: Record<string, [string, number]> = {
  "dep-form": ["IS Operator", 2500], "dep-qc": ["QC Inspector", 3000], "dep-pack": ["Packer", 2800],
  "dep-log": ["Loader", 6], "dep-furn": ["Furnace Operator", 8], "dep-batch": ["Batch Mixer", 8], "dep-maint": ["Technician", 8],
};

/** Date at local HH:MM on the given day */
const at = (day: Date, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(day); d.setHours(h, m, 0, 0); return d;
};

export function generateDemoData(now = new Date()): Dataset {
  const rnd = mulberry32(20261202);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const { departments, shifts, lines, bottleTypes } = MASTER;
  const machines = machinesFor(lines);

  const employees: Employee[] = Array.from({ length: 48 }, (_, i) => {
    const g = i + 1;
    const dept = departments[g % departments.length];
    const [job, target] = ROLE_BY_DEPT[dept.id];
    const onLine = ["dep-form", "dep-qc", "dep-pack"].includes(dept.id);
    return {
      id: `emp-${g}`, employee_code: `DEMO-${String(g).padStart(3, "0")}`,
      full_name: `${FIRST[g % 16]} ${LAST[(g * 3) % 8]}`, phone: `+91 90000 ${String(10000 + g * 7).slice(-5)}`,
      department_id: dept.id, job_role: job, shift_id: shifts[g % 3].id,
      line_id: onLine ? lines[g % 4].id : null, daily_target: target,
      hire_date: ymd(subDays(now, 200 + g * 17)), is_active: true, is_demo: true,
    };
  });
  // Give each employee a stable "ability" so the leaderboard is meaningful
  const ability = new Map(employees.map((e) => [e.id, 0.74 + rnd() * 0.26]));

  const production: ProductionRecord[] = [];
  const attendance: Attendance[] = [];
  const workLogs: WorkLog[] = [];
  const downtime: MachineDowntime[] = [];
  const truckTx: TruckTransaction[] = [];

  const trucks: Truck[] = Array.from({ length: 30 }, (_, i) => ({
    id: `trk-${i + 1}`, registration_no: `TN ${String(10 + ((i * 7) % 60)).padStart(2, "0")} DM ${1000 + i * 37}`,
    transporter: ["Demo Logistics", "Sample Carriers", "Example Freight"][i % 3], capacity_units: 24000, is_demo: true,
  }));

  for (let d = HISTORY_DAYS; d >= 0; d--) {
    const day = subDays(now, d);
    const dayStr = ymd(day);
    const isToday = d === 0;

    // Production: one run per line per shift
    for (const line of lines) {
      for (const shift of shifts) {
        const start = at(day, shift.start_time);
        if (isToday && start > now) continue;
        const end = addMinutes(start, 480);
        const target = line.rated_capacity_hr * 8;
        const elapsed = isToday ? Math.min(1, (now.getTime() - start.getTime()) / (end.getTime() - start.getTime())) : 1;
        const actual = Math.round(target * elapsed * (0.9 + rnd() * 0.18));
        const rejected = Math.round(actual * (0.015 + rnd() * (line.code === "L3" ? 0.07 : 0.045)));
        production.push(computeProduction({
          id: `pr-${dayStr}-${line.code}-${shift.id}`, production_date: dayStr, bottle_type_id: pick(bottleTypes).id,
          line_id: line.id, shift_id: shift.id, start_time: start.toISOString(),
          end_time: elapsed >= 1 ? end.toISOString() : null, target_qty: target, actual_qty: actual,
          rejected_qty: rejected, is_closed: elapsed >= 1, is_demo: true,
        }));
      }
    }

    // Downtime: ~60 % of days
    if (rnd() < 0.6) {
      const startedAt = isToday ? addMinutes(now, -Math.round(30 + rnd() * 90)) : at(day, `${String(Math.floor(rnd() * 22)).padStart(2, "0")}:15`);
      if (startedAt < now) {
        const ongoing = isToday && rnd() < 0.5;
        downtime.push(computeDowntime({
          id: `dt-${dayStr}`, machine_id: pick(machines).id, started_at: startedAt.toISOString(),
          ended_at: ongoing ? null : addMinutes(startedAt, 15 + Math.round(rnd() * 110)).toISOString(),
          kind: rnd() < 0.7 ? "unplanned" : "planned",
          reason: pick(["Mould change", "Gob feeder jam", "Lehr belt fault", "Power dip", "Preventive maintenance", "Swab / lubrication"]),
          is_demo: true,
        }));
      }
    }

    // Attendance + work logs
    for (const e of employees) {
      const shift = shifts.find((s) => s.id === e.shift_id)!;
      const shiftStart = at(day, shift.start_time);
      if (isToday && shiftStart > now) continue;
      const r = rnd();
      const status: AttendanceStatus = r < 0.05 ? "absent" : r < 0.08 ? "leave" : r < 0.15 ? "late" : r < 0.17 ? "half_day" : "present";
      const working = status === "present" || status === "late" || status === "half_day";
      const checkIn = working ? addMinutes(shiftStart, status === "late" ? 20 + Math.round(rnd() * 30) : Math.round(rnd() * 8)) : null;
      let checkOut = working ? addMinutes(shiftStart, (status === "half_day" ? 240 : 480) + (rnd() < 0.3 ? Math.round(rnd() * 90) : Math.round(rnd() * 10))) : null;
      if (isToday && checkOut && checkOut > now) checkOut = null; // still on shift
      attendance.push(computeAttendance({
        id: `at-${dayStr}-${e.id}`, employee_id: e.id, work_date: dayStr, status,
        check_in: checkIn?.toISOString() ?? null, check_out: checkOut?.toISOString() ?? null,
        standard_hours: shift.standard_hours, is_demo: true,
      }));
      if (working && !isToday) {
        const factor = (status === "half_day" ? 0.5 : 1) * ability.get(e.id)! * (0.92 + rnd() * 0.16);
        workLogs.push(computeWorkLog({
          id: `wl-${dayStr}-${e.id}`, employee_id: e.id, work_date: dayStr, task: `${e.job_role} duties`,
          assigned_units: e.daily_target, completed_units: Math.round(e.daily_target * factor),
          quality_issues: Math.floor(rnd() * rnd() * 5), is_demo: true,
        }));
      }
    }

    // Trucks
    const count = isToday ? Math.max(0, Math.floor((now.getHours() - 6) * 0.8)) : 7 + Math.floor(rnd() * 5);
    for (let k = 0; k < count; k++) {
      const arrived = isToday
        ? addMinutes(at(day, "06:00"), Math.round(((now.getTime() - at(day, "06:00").getTime()) / 60000) * ((k + rnd() * 0.9) / Math.max(count, 1))))
        : addMinutes(at(day, "06:00"), Math.round(rnd() * 840));
      const op = rnd() < 0.68 ? "loading" : "unloading";
      const cargo = op === "loading" ? "bottles" : rnd() < 0.75 ? "raw_material" : "bottles";
      const wait = 6 + Math.round(rnd() * 38);
      const service = 25 + Math.round(rnd() * 30);
      const stamps = {
        gate_in_at: addMinutes(arrived, 4), service_start_at: addMinutes(arrived, wait),
        service_end_at: addMinutes(arrived, wait + service), exited_at: addMinutes(arrived, wait + service + 8 + Math.round(rnd() * 10)),
      };
      const iso = (dt: Date) => (dt <= now ? dt.toISOString() : null);
      const tx = computeTruck({
        id: `tx-${dayStr}-${k}`, truck_id: pick(trucks).id, driver_name: `Demo Driver ${(k * 13 + d) % 40 + 1}`,
        driver_phone: `+91 90000 ${String(20000 + k * 31 + d).slice(-5)}`, operation: op, cargo,
        bottle_type_id: cargo === "bottles" ? pick(bottleTypes).id : null,
        material_description: cargo === "raw_material" ? pick(["Silica sand", "Soda ash", "Limestone", "Cullet"]) : null,
        quantity: (8 + Math.floor(rnd() * 16)) * 1000, order_id: null, arrived_at: arrived.toISOString(),
        gate_in_at: iso(stamps.gate_in_at), service_start_at: iso(stamps.service_start_at),
        service_end_at: iso(stamps.service_end_at), exited_at: iso(stamps.exited_at), is_demo: true,
      });
      // keep the timeline consistent (no exit without service end, etc.)
      if (!tx.service_start_at) { tx.service_end_at = null; tx.exited_at = null; }
      if (!tx.service_end_at) tx.exited_at = null;
      truckTx.push(computeTruck(tx));
    }
  }

  const orders: Order[] = Array.from({ length: 14 }, (_, i) => {
    const qty = (20 + Math.floor(rnd() * 60)) * 1000;
    const dispatched = i % 4 === 0 ? Math.round(qty * 0.4) : 0;
    return {
      id: `ord-${i + 1}`, order_no: `DEMO-SO-${2401 + i}`,
      customer_name: ["Sample Beverages Ltd", "Demo Pharma Co", "Example Spirits", "Test Foods Pvt Ltd"][i % 4],
      bottle_type_id: bottleTypes[i % 6].id, quantity: qty, dispatched_qty: dispatched,
      due_date: ymd(subDays(now, -((i % 20) - 2))), status: dispatched ? "partially_dispatched" : i % 3 === 0 ? "in_production" : "pending",
      is_demo: true,
    };
  });

  return {
    departments, shifts, lines, machines, bottleTypes, employees, attendance, production, workLogs,
    downtime, orders, trucks, truckTx, notifications: [], readNotificationIds: [],
  };
}

export const isDemoDataset = (d: Dataset) =>
  d.employees.some((e) => e.is_demo) || d.production.some((p) => p.is_demo) || d.truckTx.some((t) => t.is_demo);
