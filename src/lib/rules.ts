/**
 * Smart notification rules.
 * In live (Supabase) mode PostgreSQL triggers create notifications — see
 * migrations/…_automation.sql. Demo mode uses these TypeScript twins so the
 * behaviour is identical. `liveAlerts` covers time-based rules (a truck that
 * has waited too long, an ongoing breakdown) that are evaluated continuously.
 */
import { minutesSince } from "./dates";
import { fmtNum } from "./format";
import { uid } from "./format";
import type {
  AppNotification, Attendance, Dataset, MachineDowntime, ProductionRecord, Role, TableKey, TruckTransaction,
} from "./types";

export const THRESHOLDS = {
  truckWaitMinutes: Number(process.env.NEXT_PUBLIC_TRUCK_WAIT_ALERT_MINUTES ?? 45),
  rejectionPercent: Number(process.env.NEXT_PUBLIC_REJECTION_ALERT_PERCENT ?? 5),
  truckSlaMinutes: 90,
};

const OPS: Role[] = ["admin", "manager", "supervisor"];
const GATE: Role[] = ["admin", "manager", "security", "supervisor"];

function n(kind: string, severity: AppNotification["severity"], title: string, message: string,
           table: string, id: string, roles: Role[]): AppNotification {
  return { id: uid(), kind, severity, title, message, entity_table: table, entity_id: id, target_roles: roles, created_at: new Date().toISOString() };
}

export function notificationsForChange(table: TableKey, before: unknown, after: unknown, data: Dataset): AppNotification[] {
  const out: AppNotification[] = [];
  if (table === "truckTx") {
    const a = after as TruckTransaction, b = before as TruckTransaction | undefined;
    const reg = data.trucks.find((t) => t.id === a.truck_id)?.registration_no ?? "Truck";
    if (!b) out.push(n("truck_arrival", "info", "New truck arrival", `${reg} arrived for ${a.operation} (${a.driver_name}).`, "truck_transactions", a.id, GATE));
    if (a.service_end_at && !b?.service_end_at)
      out.push(n("loading_completed", "success", `${a.operation === "loading" ? "Loading" : "Unloading"} completed`,
        `${reg} finished ${a.operation} of ${fmtNum(a.quantity)} units.`, "truck_transactions", a.id, ["admin", "manager", "security"]));
  }
  if (table === "production") {
    const a = after as ProductionRecord, b = before as ProductionRecord | undefined;
    const line = data.lines.find((l) => l.id === a.line_id)?.code ?? "?";
    if (a.rejection_pct > THRESHOLDS.rejectionPercent && (!b || b.rejection_pct <= THRESHOLDS.rejectionPercent))
      out.push(n("high_rejection", "critical", "High rejection rate", `Line ${line}: ${a.rejection_pct}% rejected (limit ${THRESHOLDS.rejectionPercent}%).`, "production_records", a.id, OPS));
    if (a.is_closed && !b?.is_closed)
      out.push(a.actual_qty >= a.target_qty
        ? n("target_achieved", "success", "Production target achieved", `Line ${line} hit ${a.efficiency_pct}% of target (${fmtNum(a.actual_qty)} / ${fmtNum(a.target_qty)}).`, "production_records", a.id, OPS)
        : n("below_target", "warning", "Production below target", `Line ${line} closed at ${a.efficiency_pct}% of target (${fmtNum(a.actual_qty)} / ${fmtNum(a.target_qty)}).`, "production_records", a.id, OPS));
  }
  if (table === "downtime" && !before) {
    const a = after as MachineDowntime;
    const m = data.machines.find((x) => x.id === a.machine_id)?.name ?? "Machine";
    out.push(n("downtime", a.kind === "unplanned" ? "critical" : "info", "Machine downtime", `${m} stopped (${a.kind}): ${a.reason}`, "machine_downtime", a.id, OPS));
  }
  if (table === "attendance") {
    const a = after as Attendance, b = before as Attendance | undefined;
    if ((a.status === "absent" || a.status === "late") && b?.status !== a.status) {
      const name = data.employees.find((e) => e.id === a.employee_id)?.full_name ?? "Employee";
      out.push(n("attendance", "warning", "Attendance issue", `${name} marked ${a.status} on ${a.work_date}.`, "attendance", a.id, OPS));
    }
  }
  return out;
}

/** Continuously evaluated alerts (both modes). Stable ids so read-state sticks. */
export function liveAlerts(data: Dataset, now = new Date()): AppNotification[] {
  const out: AppNotification[] = [];
  for (const t of data.truckTx) {
    if ((t.status === "arrived" || t.status === "waiting")) {
      const mins = minutesSince(t.arrived_at, now);
      if (mins > THRESHOLDS.truckWaitMinutes) {
        const reg = data.trucks.find((x) => x.id === t.truck_id)?.registration_no ?? "Truck";
        out.push({ id: `live-wait-${t.id}`, kind: "truck_waiting", severity: "warning", title: "Truck waiting too long",
          message: `${reg} has been waiting ${Math.round(mins)} min (limit ${THRESHOLDS.truckWaitMinutes}).`,
          entity_table: "truck_transactions", entity_id: t.id, target_roles: GATE,
          created_at: new Date(new Date(t.arrived_at).getTime() + THRESHOLDS.truckWaitMinutes * 60000).toISOString() });
      }
    }
  }
  for (const d of data.downtime) {
    if (!d.ended_at) {
      const m = data.machines.find((x) => x.id === d.machine_id)?.name ?? "Machine";
      out.push({ id: `live-down-${d.id}`, kind: "downtime", severity: "critical", title: "Machine still down",
        message: `${m} down for ${Math.round(minutesSince(d.started_at, now))} min — ${d.reason}.`,
        entity_table: "machine_downtime", entity_id: d.id, target_roles: OPS, created_at: d.started_at });
    }
  }
  return out;
}
