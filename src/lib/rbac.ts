import type { Role } from "./types";

export type Permission =
  | "dashboard:view" | "trucks:view" | "trucks:register" | "trucks:update" | "trucks:delete"
  | "production:view" | "production:edit" | "downtime:edit"
  | "employees:view" | "employees:edit" | "attendance:edit" | "worklogs:edit"
  | "orders:view" | "orders:edit" | "analytics:view" | "reports:view"
  | "notifications:view" | "settings:admin" | "self:view";

const ALL: Permission[] = [
  "dashboard:view", "trucks:view", "trucks:register", "trucks:update", "trucks:delete",
  "production:view", "production:edit", "downtime:edit", "employees:view", "employees:edit",
  "attendance:edit", "worklogs:edit", "orders:view", "orders:edit", "analytics:view", "reports:view",
  "notifications:view", "settings:admin", "self:view",
];

/** Mirrors the RLS policies in supabase/migrations/…_security_rls.sql */
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  admin: ALL,
  manager: ALL.filter((p) => p !== "settings:admin"),
  supervisor: [
    "dashboard:view", "trucks:view", "trucks:update", "production:view", "production:edit", "downtime:edit",
    "employees:view", "attendance:edit", "worklogs:edit", "orders:view", "analytics:view", "reports:view",
    "notifications:view", "self:view",
  ],
  security: ["trucks:view", "trucks:register", "trucks:update", "orders:view", "notifications:view", "self:view"],
  employee: ["self:view"],
};

export const can = (role: Role | undefined, p: Permission) => !!role && ROLE_PERMISSIONS[role].includes(p);

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin", manager: "Manager", supervisor: "Supervisor", security: "Security", employee: "Employee",
};
export const ROLE_DESCRIPTION: Record<Role, string> = {
  admin: "Full factory management access",
  manager: "Production, trucks, employees and reports",
  supervisor: "Shift and department management",
  security: "Truck entry and exit registration",
  employee: "Personal attendance and assigned work",
};

/** First page each role lands on */
export const HOME_FOR: Record<Role, string> = {
  admin: "/", manager: "/", supervisor: "/", security: "/trucks", employee: "/me",
};
