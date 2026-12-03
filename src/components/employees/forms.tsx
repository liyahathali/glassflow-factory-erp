"use client";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Button, Field, Input, Modal, Select } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { today } from "@/lib/dates";
import { useFactory } from "@/lib/store";
import type { Employee, WorkLog } from "@/lib/types";
import { tr } from "@/lib/i18n";

const empSchema = z.object({
  employee_code: z.string().trim().min(2, "Required").max(20).regex(/^[A-Za-z0-9-]+$/, "Letters, numbers and dashes only"),
  full_name: z.string().trim().min(2, "Required").max(80),
  phone: z.string().trim().regex(/^\+?[\d\s-]{7,16}$/, "Enter a valid phone number").or(z.literal("")),
  department_id: z.string().min(1, "Choose a department"),
  job_role: z.string().trim().min(2, "Required").max(60),
  shift_id: z.string().min(1, "Choose a shift"),
  line_id: z.string(),
  daily_target: z.coerce.number().int().min(0, "Must be 0 or more").max(1_000_000),
  hire_date: z.string(),
  is_active: z.boolean(),
});

export function EmployeeForm({ open, employee, onClose }: { open: boolean; employee: Employee | null; onClose: () => void }) {
  const { data, save } = useFactory();
  const toast = useToast();
  const [f, setF] = useState<z.input<typeof empSchema>>({} as never);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    const next = data.employees.length + 1;
    setF(employee ? {
      employee_code: employee.employee_code, full_name: employee.full_name, phone: employee.phone ?? "", department_id: employee.department_id ?? "",
      job_role: employee.job_role, shift_id: employee.shift_id ?? "", line_id: employee.line_id ?? "", daily_target: employee.daily_target,
      hire_date: employee.hire_date ?? "", is_active: employee.is_active,
    } : {
      employee_code: `EMP-${String(next).padStart(4, "0")}`, full_name: "", phone: "", department_id: "", job_role: "", shift_id: data.shifts[0]?.id ?? "",
      line_id: "", daily_target: 0, hire_date: today(), is_active: true,
    });
  }, [open, employee, data.employees.length, data.shifts]);

  const set = (k: string, v: unknown) => setF((s) => ({ ...s, [k]: v }));

  async function submit() {
    const r = empSchema.safeParse(f);
    if (!r.success) return setErrors(Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])));
    if (data.employees.some((e) => e.employee_code.toLowerCase() === r.data.employee_code.toLowerCase() && e.id !== employee?.id))
      return setErrors({ employee_code: "This employee ID already exists" });
    setBusy(true);
    try {
      await save("employees", { id: employee?.id, ...r.data, phone: r.data.phone || null, line_id: r.data.line_id || null, hire_date: r.data.hire_date || null });
      toast(employee ? "Employee updated" : "Employee added");
      onClose();
    } catch (x) { toast(x instanceof Error ? x.message : "Could not save", "error"); } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title={employee ? "Edit employee" : "Add employee"} wide
      footer={<><Button variant="secondary" onClick={onClose}>{tr("Cancel")}</Button><Button loading={busy} onClick={submit}>{tr("Save")}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tr("Employee ID")} error={errors.employee_code}>{(id) => <Input id={id} className="font-mono" value={f.employee_code ?? ""} onChange={(e) => set("employee_code", e.target.value)} />}</Field>
        <Field label={tr("Full name")} error={errors.full_name}>{(id) => <Input id={id} value={f.full_name ?? ""} onChange={(e) => set("full_name", e.target.value)} />}</Field>
        <Field label={tr("Department")} error={errors.department_id}>{(id) => <Select id={id} value={f.department_id ?? ""} onChange={(e) => set("department_id", e.target.value)}><option value="">{tr("Select…")}</option>{data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>}</Field>
        <Field label={tr("Job role")} error={errors.job_role}>{(id) => <Input id={id} list="job-roles" value={f.job_role ?? ""} onChange={(e) => set("job_role", e.target.value)} />}</Field>
        <datalist id="job-roles">{Array.from(new Set(data.employees.map((e) => e.job_role))).map((r) => <option key={r} value={r} />)}</datalist>
        <Field label={tr("Shift")} error={errors.shift_id}>{(id) => <Select id={id} value={f.shift_id ?? ""} onChange={(e) => set("shift_id", e.target.value)}>{data.shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
        <Field label={tr("Assigned production line")}>{(id) => <Select id={id} value={f.line_id ?? ""} onChange={(e) => set("line_id", e.target.value)}><option value="">{tr("Not line-based")}</option>{data.lines.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>}</Field>
        <Field label={tr("Daily target (units / tasks)")} error={errors.daily_target} hint={tr("Performance is measured against this, so different roles are compared fairly")}>{(id) => <Input id={id} type="number" min={0} value={String(f.daily_target ?? 0)} onChange={(e) => set("daily_target", e.target.value)} />}</Field>
        <Field label={tr("Phone")} error={errors.phone}>{(id) => <Input id={id} type="tel" value={f.phone ?? ""} onChange={(e) => set("phone", e.target.value)} />}</Field>
        <Field label={tr("Hire date")}>{(id) => <Input id={id} type="date" value={f.hire_date ?? ""} onChange={(e) => set("hire_date", e.target.value)} />}</Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-cyan-600" checked={!!f.is_active} onChange={(e) => set("is_active", e.target.checked)} /> {tr("Active employee")}</label>
      </div>
    </Modal>
  );
}

export function WorkLogForm({ open, employee, date, onClose }: { open: boolean; employee: Employee | null; date: string; onClose: () => void }) {
  const { data, save } = useFactory();
  const toast = useToast();
  const existing: WorkLog | undefined = employee ? data.workLogs.find((w) => w.employee_id === employee.id && w.work_date === date) : undefined;
  const [f, setF] = useState({ task: "", assigned: "", completed: "", issues: "0" });
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !employee) return;
    setErr(null);
    setF(existing ? { task: existing.task, assigned: String(existing.assigned_units), completed: String(existing.completed_units), issues: String(existing.quality_issues) }
      : { task: `${employee.job_role} duties`, assigned: String(employee.daily_target), completed: "", issues: "0" });
  }, [open, employee, existing]);

  async function submit() {
    const a = Number(f.assigned), c = Number(f.completed), q = Number(f.issues);
    if (!f.task.trim()) return setErr(tr("Describe the task."));
    if (![a, c, q].every((n) => Number.isInteger(n) && n >= 0) || f.completed === "") return setErr(tr("Enter whole numbers (0 or more)."));
    await save("workLogs", { id: existing?.id, employee_id: employee!.id, work_date: date, task: f.task.trim(), assigned_units: a, completed_units: c, quality_issues: q });
    toast(tr("Work logged"));
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title={`${tr("Daily work")} · ${employee?.full_name ?? ""}`}
      footer={<><Button variant="secondary" onClick={onClose}>{tr("Cancel")}</Button><Button onClick={submit}>{tr("Save")}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={tr("Task / assignment")} className="sm:col-span-3">{(id) => <Input id={id} maxLength={120} value={f.task} onChange={(e) => setF({ ...f, task: e.target.value })} />}</Field>
        <Field label={tr("Assigned")}>{(id) => <Input id={id} type="number" min={0} value={f.assigned} onChange={(e) => setF({ ...f, assigned: e.target.value })} />}</Field>
        <Field label={tr("Completed")}>{(id) => <Input id={id} type="number" min={0} value={f.completed} onChange={(e) => setF({ ...f, completed: e.target.value })} />}</Field>
        <Field label={tr("Quality issues")}>{(id) => <Input id={id} type="number" min={0} value={f.issues} onChange={(e) => setF({ ...f, issues: e.target.value })} />}</Field>
      </div>
      {f.assigned && f.completed && Number(f.assigned) > 0 && <p className="muted mt-3 text-sm">{tr("Completion:")} <strong className="kpi-num">{((Number(f.completed) / Number(f.assigned)) * 100).toFixed(1)}%</strong> {tr("of assigned work")}</p>}
      {err && <p className="mt-3 text-sm text-rose-500" role="alert">{err}</p>}
    </Modal>
  );
}
