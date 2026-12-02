/**
 * Row types mirror supabase/migrations exactly (snake_case) so the same
 * objects flow between PostgreSQL, the demo store and the UI.
 */

export type Role = "admin" | "manager" | "supervisor" | "security" | "employee";
export type TruckOperation = "loading" | "unloading";
export type CargoKind = "bottles" | "raw_material" | "other";
export type TruckStatus = "arrived" | "waiting" | "in_service" | "completed" | "exited";
export type AttendanceStatus = "present" | "late" | "half_day" | "absent" | "leave";
export type OrderStatus = "pending" | "in_production" | "partially_dispatched" | "completed" | "cancelled";
export type DowntimeKind = "planned" | "unplanned";
export type Severity = "info" | "success" | "warning" | "critical";

interface Base {
  id: string;
  created_at?: string;
  updated_at?: string;
}
interface DemoFlag {
  is_demo?: boolean;
}

export interface Department extends Base { code: string; name: string }
export interface Shift extends Base { name: string; start_time: string; end_time: string; standard_hours: number }
export interface ProductionLine extends Base {
  code: string; name: string; department_id: string | null; rated_capacity_hr: number; is_active: boolean;
}
export interface Machine extends Base { code: string; name: string; line_id: string | null; is_active: boolean }
export interface BottleType extends Base {
  sku: string; name: string; capacity_ml: number; glass_color: string; weight_g: number | null; is_active: boolean;
}

export interface Employee extends Base, DemoFlag {
  employee_code: string;
  full_name: string;
  phone: string | null;
  department_id: string | null;
  job_role: string;
  shift_id: string | null;
  line_id: string | null;
  daily_target: number;
  hire_date: string | null;
  is_active: boolean;
  user_id?: string | null;
}

export interface Attendance extends Base, DemoFlag {
  employee_id: string;
  work_date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  check_in: string | null;
  check_out: string | null;
  standard_hours: number;
  notes?: string | null;
  // generated
  worked_hours: number;
  overtime_hours: number;
}

export interface ProductionRecord extends Base, DemoFlag {
  production_date: string;
  bottle_type_id: string;
  line_id: string;
  shift_id: string;
  start_time: string | null;
  end_time: string | null;
  target_qty: number;
  actual_qty: number;
  rejected_qty: number;
  is_closed: boolean;
  notes?: string | null;
  // generated
  accepted_qty: number;
  efficiency_pct: number;
  rejection_pct: number;
}

export interface WorkLog extends Base, DemoFlag {
  employee_id: string;
  work_date: string;
  production_record_id?: string | null;
  task: string;
  assigned_units: number;
  completed_units: number;
  quality_issues: number;
  // generated
  completion_pct: number;
}

export interface MachineDowntime extends Base, DemoFlag {
  machine_id: string;
  started_at: string;
  ended_at: string | null;
  kind: DowntimeKind;
  reason: string;
  // generated (null while ongoing)
  duration_minutes: number | null;
}

export interface Order extends Base, DemoFlag {
  order_no: string;
  customer_name: string;
  bottle_type_id: string;
  quantity: number;
  dispatched_qty: number;
  due_date: string | null;
  status: OrderStatus;
}

export interface Truck extends Base, DemoFlag {
  registration_no: string;
  transporter: string | null;
  capacity_units: number | null;
}

export interface TruckTransaction extends Base, DemoFlag {
  truck_id: string;
  driver_name: string;
  driver_phone: string | null;
  operation: TruckOperation;
  cargo: CargoKind;
  bottle_type_id: string | null;
  material_description: string | null;
  quantity: number;
  order_id: string | null;
  arrived_at: string;
  gate_in_at: string | null;
  service_start_at: string | null;
  service_end_at: string | null;
  exited_at: string | null;
  notes?: string | null;
  // derived / generated
  status: TruckStatus;
  waiting_minutes: number | null;
  service_minutes: number | null;
  turnaround_minutes: number | null;
}

export interface AppNotification extends Base {
  kind: string;
  severity: Severity;
  title: string;
  message: string;
  entity_table: string | null;
  entity_id: string | null;
  target_roles: Role[];
  created_at: string;
}

export interface Dataset {
  departments: Department[];
  shifts: Shift[];
  lines: ProductionLine[];
  machines: Machine[];
  bottleTypes: BottleType[];
  employees: Employee[];
  attendance: Attendance[];
  production: ProductionRecord[];
  workLogs: WorkLog[];
  downtime: MachineDowntime[];
  orders: Order[];
  trucks: Truck[];
  truckTx: TruckTransaction[];
  notifications: AppNotification[];
  readNotificationIds: string[];
}

export type TableKey = Exclude<keyof Dataset, "readNotificationIds">;

/** Dataset key → PostgreSQL table name */
export const TABLES: Record<TableKey, string> = {
  departments: "departments",
  shifts: "shifts",
  lines: "production_lines",
  machines: "machines",
  bottleTypes: "bottle_types",
  employees: "employees",
  attendance: "attendance",
  production: "production_records",
  workLogs: "work_logs",
  downtime: "machine_downtime",
  orders: "orders",
  trucks: "trucks",
  truckTx: "truck_transactions",
  notifications: "notifications",
};

/** Columns PostgreSQL computes itself – never sent on insert/update. */
export const GENERATED_COLUMNS: Partial<Record<TableKey, string[]>> = {
  production: ["accepted_qty", "efficiency_pct", "rejection_pct"],
  truckTx: ["status", "waiting_minutes", "service_minutes", "turnaround_minutes"],
  attendance: ["worked_hours", "overtime_hours"],
  downtime: ["duration_minutes"],
  workLogs: ["completion_pct"],
};

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  employee_id: string | null;
}
