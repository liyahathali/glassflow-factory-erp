"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/lib/auth";
import { computeProduction } from "@/lib/calculations";
import { fromLocalInput, toLocalInput, today } from "@/lib/dates";
import { fmtNum } from "@/lib/format";
import { can } from "@/lib/rbac";
import { THRESHOLDS } from "@/lib/rules";
import { useFactory } from "@/lib/store";
import type { MachineDowntime, ProductionRecord } from "@/lib/types";
import { tr } from "@/lib/i18n";

const int = (v: string) => (v === "" ? NaN : Number(v));

export function ProductionForm({ open, record, onClose }: { open: boolean; record: ProductionRecord | null; onClose: () => void }) {
  const { data, save, remove } = useFactory();
  const { user } = useAuth();
  const toast = useToast();
  const [f, setF] = useState<Record<string, string | boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setF(record ? {
      production_date: record.production_date, line_id: record.line_id, shift_id: record.shift_id, bottle_type_id: record.bottle_type_id,
      start_time: toLocalInput(record.start_time), end_time: toLocalInput(record.end_time), target_qty: String(record.target_qty),
      actual_qty: String(record.actual_qty), rejected_qty: String(record.rejected_qty), is_closed: record.is_closed, notes: record.notes ?? "",
    } : {
      production_date: today(), line_id: data.lines[0]?.id ?? "", shift_id: data.shifts[0]?.id ?? "", bottle_type_id: data.bottleTypes[0]?.id ?? "",
      start_time: "", end_time: "", target_qty: String((data.lines[0]?.rated_capacity_hr ?? 0) * 8), actual_qty: "0", rejected_qty: "0", is_closed: false, notes: "",
    });
  }, [open, record, data.lines, data.shifts, data.bottleTypes]);

  const set = (k: string, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));
  const target = int(String(f.target_qty ?? "")), actual = int(String(f.actual_qty ?? "")), rejected = int(String(f.rejected_qty ?? ""));
  const preview = useMemo(() => {
    try {
      if ([target, actual, rejected].some(Number.isNaN)) return null;
      return computeProduction({ target_qty: target, actual_qty: actual, rejected_qty: rejected } as ProductionRecord);
    } catch { return null; }
  }, [target, actual, rejected]);

  async function submit() {
    const e: Record<string, string> = {};
    if (!f.production_date) e.production_date = "Required";
    if (!f.line_id) e.line_id = "Required";
    if (!f.shift_id) e.shift_id = "Required";
    if (!f.bottle_type_id) e.bottle_type_id = "Required";
    if (!(target > 0)) e.target_qty = "Target must be more than 0";
    if (!(actual >= 0) || !Number.isInteger(actual)) e.actual_qty = "Enter a whole number ≥ 0";
    if (!(rejected >= 0) || !Number.isInteger(rejected)) e.rejected_qty = "Enter a whole number ≥ 0";
    else if (rejected > actual) e.rejected_qty = "Cannot exceed actual production";
    if (f.start_time && f.end_time && String(f.end_time) < String(f.start_time)) e.end_time = "End must be after start";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await save("production", {
        id: record?.id, production_date: String(f.production_date), line_id: String(f.line_id), shift_id: String(f.shift_id),
        bottle_type_id: String(f.bottle_type_id), start_time: fromLocalInput(String(f.start_time)), end_time: fromLocalInput(String(f.end_time)),
        target_qty: target, actual_qty: actual, rejected_qty: rejected, is_closed: Boolean(f.is_closed), notes: String(f.notes) || null,
      });
      toast(record ? "Production record updated" : "Production record saved");
      onClose();
    } catch (x) { toast(x instanceof Error ? x.message : "Could not save", "error"); } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title={record ? "Edit production run" : "Log production run"} wide
      footer={<>
        {record && can(user?.role, "production:edit") && <Button variant="ghost" className="mr-auto text-rose-500" icon={<Trash2 className="h-4 w-4" />}
          onClick={async () => { if (confirm(tr("Delete this production record?"))) { await remove("production", record.id); toast(tr("Deleted")); onClose(); } }}>{tr("Delete")}</Button>}
        <Button variant="secondary" onClick={onClose}>{tr("Cancel")}</Button><Button loading={busy} onClick={submit}>{tr("Save")}</Button>
      </>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={tr("Production date")} error={errors.production_date}>{(id) => <Input id={id} type="date" value={String(f.production_date ?? "")} max={today()} onChange={(e) => set("production_date", e.target.value)} />}</Field>
        <Field label={tr("Production line")} error={errors.line_id}>{(id) => (
          <Select id={id} value={String(f.line_id ?? "")} onChange={(e) => {
            set("line_id", e.target.value);
            const l = data.lines.find((x) => x.id === e.target.value);
            if (l && !record) set("target_qty", String(l.rated_capacity_hr * 8));
          }}>{data.lines.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>
        )}</Field>
        <Field label={tr("Shift")} error={errors.shift_id}>{(id) => <Select id={id} value={String(f.shift_id ?? "")} onChange={(e) => set("shift_id", e.target.value)}>{data.shifts.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.start_time}–{s.end_time})</option>)}</Select>}</Field>
        <Field label={tr("Bottle model / type")} className="sm:col-span-3" error={errors.bottle_type_id}>{(id) => <Select id={id} value={String(f.bottle_type_id ?? "")} onChange={(e) => set("bottle_type_id", e.target.value)}>{data.bottleTypes.map((b) => <option key={b.id} value={b.id}>{b.sku} · {b.name} · {b.glass_color}</option>)}</Select>}</Field>
        <Field label={tr("Start time")} error={errors.start_time}>{(id) => <Input id={id} type="datetime-local" value={String(f.start_time ?? "")} onChange={(e) => set("start_time", e.target.value)} />}</Field>
        <Field label={tr("End time")} error={errors.end_time}>{(id) => <Input id={id} type="datetime-local" value={String(f.end_time ?? "")} onChange={(e) => set("end_time", e.target.value)} />}</Field>
        <div />
        <Field label={tr("Target quantity")} error={errors.target_qty} hint={tr("Defaults to line capacity × 8 h")}>{(id) => <Input id={id} type="number" inputMode="numeric" min={1} value={String(f.target_qty ?? "")} onChange={(e) => set("target_qty", e.target.value)} />}</Field>
        <Field label={tr("Actual manufactured")} error={errors.actual_qty}>{(id) => <Input id={id} type="number" inputMode="numeric" min={0} value={String(f.actual_qty ?? "")} onChange={(e) => set("actual_qty", e.target.value)} />}</Field>
        <Field label={tr("Rejected quantity")} error={errors.rejected_qty}>{(id) => <Input id={id} type="number" inputMode="numeric" min={0} value={String(f.rejected_qty ?? "")} onChange={(e) => set("rejected_qty", e.target.value)} />}</Field>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-steel-100/70 p-3 text-center dark:bg-white/[0.03]" aria-live="polite">
        <div><div className="muted text-[11px]">{tr("Accepted (auto)")}</div><div className="kpi-num text-lg font-semibold">{preview ? fmtNum(preview.accepted_qty) : "—"}</div></div>
        <div><div className="muted text-[11px]">{tr("Efficiency (auto)")}</div><div className="kpi-num text-lg font-semibold">{preview ? `${preview.efficiency_pct}%` : "—"}</div></div>
        <div><div className="muted text-[11px]">{tr("Rejection (auto)")}</div><div className="kpi-num text-lg font-semibold">{preview ? <span className={preview.rejection_pct > THRESHOLDS.rejectionPercent ? "text-rose-500" : ""}>{preview.rejection_pct}%</span> : "—"}</div></div>
      </div>

      <label className="mt-4 flex items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4 accent-cyan-600" checked={Boolean(f.is_closed)} onChange={(e) => set("is_closed", e.target.checked)} />
        {tr("Run finished (closes the shift run and triggers target alerts)")}
      </label>
      <Field label={tr("Notes")} className="mt-3">{(id) => <Textarea id={id} maxLength={500} value={String(f.notes ?? "")} onChange={(e) => set("notes", e.target.value)} />}</Field>
    </Modal>
  );
}

export function DowntimeForm({ open, record, onClose }: { open: boolean; record: MachineDowntime | null; onClose: () => void }) {
  const { data, save, remove } = useFactory();
  const toast = useToast();
  const [f, setF] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setF(record ? { machine_id: record.machine_id, started_at: toLocalInput(record.started_at), ended_at: toLocalInput(record.ended_at), kind: record.kind, reason: record.reason }
      : { machine_id: data.machines[0]?.id ?? "", started_at: toLocalInput(new Date().toISOString()), ended_at: "", kind: "unplanned", reason: "" });
  }, [open, record, data.machines]);

  async function submit() {
    if (!f.machine_id || !f.started_at || !f.reason?.trim()) return setErr(tr("Machine, start time and reason are required."));
    if (f.ended_at && f.ended_at < f.started_at) return setErr(tr("End time must be after start time."));
    setBusy(true);
    try {
      await save("downtime", { id: record?.id, machine_id: f.machine_id, started_at: fromLocalInput(f.started_at)!, ended_at: fromLocalInput(f.ended_at), kind: f.kind as MachineDowntime["kind"], reason: f.reason.trim() });
      toast(record ? "Downtime updated" : "Downtime logged");
      onClose();
    } catch (x) { setErr(x instanceof Error ? x.message : "Could not save"); } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title={record ? "Edit downtime" : "Log machine downtime"}
      footer={<>
        {record && <Button variant="ghost" className="mr-auto text-rose-500" onClick={async () => { if (confirm(tr("Delete this downtime event?"))) { await remove("downtime", record.id); onClose(); } }}>{tr("Delete")}</Button>}
        <Button variant="secondary" onClick={onClose}>{tr("Cancel")}</Button><Button loading={busy} onClick={submit}>{tr("Save")}</Button>
      </>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tr("Machine")} className="sm:col-span-2">{(id) => <Select id={id} value={f.machine_id ?? ""} onChange={(e) => setF({ ...f, machine_id: e.target.value })}>{data.machines.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}</Select>}</Field>
        <Field label={tr("Stopped at")}>{(id) => <Input id={id} type="datetime-local" value={f.started_at ?? ""} onChange={(e) => setF({ ...f, started_at: e.target.value })} />}</Field>
        <Field label={tr("Restarted at")} hint={tr("Leave empty while still down")}>{(id) => (
          <div className="flex gap-2"><Input id={id} type="datetime-local" value={f.ended_at ?? ""} onChange={(e) => setF({ ...f, ended_at: e.target.value })} />
            <Button type="button" variant="secondary" size="sm" className="h-10 shrink-0" onClick={() => setF({ ...f, ended_at: toLocalInput(new Date().toISOString()) })}>{tr("Now")}</Button></div>
        )}</Field>
        <Field label={tr("Type")}>{(id) => <Select id={id} value={f.kind ?? "unplanned"} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="unplanned">{tr("Unplanned (breakdown)")}</option><option value="planned">{tr("Planned (maintenance)")}</option></Select>}</Field>
        <Field label={tr("Reason")}>{(id) => <Input id={id} list="dt-reasons" maxLength={160} value={f.reason ?? ""} onChange={(e) => setF({ ...f, reason: e.target.value })} />}</Field>
        <datalist id="dt-reasons">{["Mould change", "Gob feeder jam", "Lehr belt fault", "Power dip", "Preventive maintenance", "Swab / lubrication"].map((r) => <option key={r} value={r} />)}</datalist>
      </div>
      {err && <p className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-600" role="alert">{err}</p>}
      {record && !record.ended_at && <p className="mt-3"><Badge tone="critical">{tr("Machine is currently down")}</Badge></p>}
    </Modal>
  );
}
