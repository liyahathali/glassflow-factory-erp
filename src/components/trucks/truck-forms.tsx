"use client";
import { motion } from "framer-motion";
import { Check, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Badge, Button, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/lib/auth";
import { fmtDateTime, fmtDuration, fromLocalInput, minutesSince, toLocalInput } from "@/lib/dates";
import { cn, fmtNum } from "@/lib/format";
import { can } from "@/lib/rbac";
import { useFactory, useLookups } from "@/lib/store";
import type { CargoKind, TruckOperation, TruckTransaction } from "@/lib/types";
import { STAGES, STATUS_LABEL, STATUS_TONE } from "./pipeline";
import { tr } from "@/lib/i18n";

const REG = /^[A-Z]{2}[ -]?\d{1,2}[ -]?[A-Z]{0,3}[ -]?\d{1,4}$/i;
const schema = z.object({
  registration_no: z.string().trim().min(4, "Enter the registration number").max(20)
    .refine((v) => REG.test(v), "Use a format like TN 09 AB 1234"),
  driver_name: z.string().trim().min(2, "Driver name is required").max(80),
  driver_phone: z.string().trim().regex(/^\+?[\d\s-]{7,16}$/, "Enter a valid phone number").or(z.literal("")),
  operation: z.enum(["loading", "unloading"]),
  cargo: z.enum(["bottles", "raw_material", "other"]),
  bottle_type_id: z.string().optional(),
  material_description: z.string().max(120).optional(),
  quantity: z.coerce.number().int("Whole units only").positive("Quantity must be more than 0").max(1_000_000),
  order_id: z.string().optional(),
  arrived_at: z.string().min(1, "Arrival time is required"),
}).refine((v) => v.cargo !== "bottles" || !!v.bottle_type_id, { path: ["bottle_type_id"], message: "Choose the bottle type" })
  .refine((v) => v.cargo !== "raw_material" || !!v.material_description?.trim(), { path: ["material_description"], message: "Describe the material" });

type FormState = z.input<typeof schema>;
const blank = (): FormState => ({
  registration_no: "", driver_name: "", driver_phone: "", operation: "loading", cargo: "bottles", bottle_type_id: "",
  material_description: "", quantity: "" as unknown as number, order_id: "", arrived_at: toLocalInput(new Date().toISOString()),
});

export function TruckForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, save } = useFactory();
  const toast = useToast();
  const [f, setF] = useState<FormState>(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setF(blank()); setErrors({}); } }, [open]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const known = data.trucks.find((t) => t.registration_no.replace(/\s|-/g, "").toUpperCase() === String(f.registration_no).replace(/\s|-/g, "").toUpperCase());
  const openOrders = data.orders.filter((o) => o.status !== "completed" && o.status !== "cancelled" && (!f.bottle_type_id || o.bottle_type_id === f.bottle_type_id));

  async function submit() {
    const r = schema.safeParse(f);
    if (!r.success) {
      setErrors(Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    const v = r.data;
    setBusy(true);
    try {
      const truck = known ?? await save("trucks", { registration_no: v.registration_no.toUpperCase().replace(/\s+/g, " ").trim(), transporter: null, capacity_units: null });
      await save("truckTx", {
        truck_id: truck.id, driver_name: v.driver_name.trim(), driver_phone: v.driver_phone || null,
        operation: v.operation as TruckOperation, cargo: v.cargo as CargoKind,
        bottle_type_id: v.cargo === "bottles" ? v.bottle_type_id! : null,
        material_description: v.cargo !== "bottles" ? v.material_description?.trim() || null : null,
        quantity: v.quantity, order_id: v.operation === "loading" && v.order_id ? v.order_id : null,
        arrived_at: fromLocalInput(v.arrived_at)!, gate_in_at: null, service_start_at: null, service_end_at: null, exited_at: null,
      });
      toast(`${truck.registration_no} registered`);
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save", "error");
    } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title={tr("Register truck arrival")} wide
      footer={<><Button variant="secondary" onClick={onClose}>{tr("Cancel")}</Button><Button loading={busy} onClick={submit}>{tr("Register arrival")}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tr("Registration number")} error={errors.registration_no} hint={known ? "Known truck — history will be linked" : "New trucks are added automatically"}>
          {(id) => <><Input id={id} list="truck-regs" placeholder={tr("TN 09 AB 1234")} className="font-mono uppercase" value={f.registration_no} onChange={(e) => set("registration_no", e.target.value)} />
            <datalist id="truck-regs">{data.trucks.map((t) => <option key={t.id} value={t.registration_no} />)}</datalist></>}
        </Field>
        <Field label={tr("Arrival date & time")} error={errors.arrived_at}>{(id) => <Input id={id} type="datetime-local" value={f.arrived_at} onChange={(e) => set("arrived_at", e.target.value)} />}</Field>
        <Field label={tr("Driver name")} error={errors.driver_name}>{(id) => <Input id={id} value={f.driver_name} onChange={(e) => set("driver_name", e.target.value)} autoComplete="off" />}</Field>
        <Field label={tr("Driver phone")} error={errors.driver_phone}>{(id) => <Input id={id} type="tel" inputMode="tel" placeholder="+91 98765 43210" value={f.driver_phone} onChange={(e) => set("driver_phone", e.target.value)} />}</Field>
        <Field label={tr("Operation")}>{() => (
          <div className="grid grid-cols-2 gap-2">
            {(["loading", "unloading"] as const).map((o) => (
              <button key={o} type="button" onClick={() => { set("operation", o); if (o === "loading") set("cargo", "bottles"); }}
                className={cn("h-10 rounded-xl border text-sm font-medium capitalize transition", f.operation === o ? "border-glass-500 bg-glass-500/10 text-glass-600 dark:text-glass-400" : "border-steel-200 dark:border-white/10")}>{tr(o === "loading" ? "Loading" : "Unloading")}</button>
            ))}
          </div>
        )}</Field>
        <Field label={tr("Cargo")}>{(id) => (
          <Select id={id} value={f.cargo} onChange={(e) => set("cargo", e.target.value as CargoKind)}>
            <option value="bottles">{tr("Glass bottles")}</option>
            {f.operation === "unloading" && <option value="raw_material">{tr("Raw material")}</option>}
            <option value="other">{tr("Other goods")}</option>
          </Select>
        )}</Field>
        {f.cargo === "bottles" ? (
          <Field label={tr("Bottle type")} error={errors.bottle_type_id}>{(id) => (
            <Select id={id} value={f.bottle_type_id} onChange={(e) => set("bottle_type_id", e.target.value)}>
              <option value="">{tr("Select…")}</option>
              {data.bottleTypes.filter((b) => b.is_active).map((b) => <option key={b.id} value={b.id}>{b.name} · {b.glass_color}</option>)}
            </Select>
          )}</Field>
        ) : (
          <Field label={tr("Material / goods")} error={errors.material_description}>{(id) => <Input id={id} placeholder={tr("e.g. Silica sand")} value={f.material_description} onChange={(e) => set("material_description", e.target.value)} />}</Field>
        )}
        <Field label={tr("Quantity (units)")} error={errors.quantity}>{(id) => <Input id={id} type="number" inputMode="numeric" min={1} value={f.quantity as number} onChange={(e) => set("quantity", e.target.value as unknown as number)} />}</Field>
        {f.operation === "loading" && (
          <Field label={tr("Customer order (optional)")} className="sm:col-span-2" hint={tr("Completed loading is automatically added to the order's dispatched quantity")}>{(id) => (
            <Select id={id} value={f.order_id} onChange={(e) => set("order_id", e.target.value)}>
              <option value="">{tr("No order linked")}</option>
              {openOrders.map((o) => <option key={o.id} value={o.id}>{o.order_no} · {o.customer_name} · {fmtNum(o.quantity - o.dispatched_qty)} left</option>)}
            </Select>
          )}</Field>
        )}
      </div>
    </Modal>
  );
}

const NEXT_STEP: Partial<Record<TruckTransaction["status"], { field: keyof TruckTransaction; label: (t: TruckTransaction) => string }>> = {
  arrived: { field: "gate_in_at", label: () => tr("Gate in · move to waiting") },
  waiting: { field: "service_start_at", label: (t) => tr(`Start ${t.operation}`) },
  in_service: { field: "service_end_at", label: (t) => tr(`Complete ${t.operation}`) },
  completed: { field: "exited_at", label: () => tr("Record exit") },
};

export function TruckDetail({ tx, onClose }: { tx: TruckTransaction | null; onClose: () => void }) {
  const { user } = useAuth();
  const { save, remove, now } = useFactory();
  const lk = useLookups();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  useEffect(() => {
    if (tx) {
      setEdit({ arrived_at: toLocalInput(tx.arrived_at), gate_in_at: toLocalInput(tx.gate_in_at), service_start_at: toLocalInput(tx.service_start_at), service_end_at: toLocalInput(tx.service_end_at), exited_at: toLocalInput(tx.exited_at) });
      setNotes(tx.notes ?? "");
    }
  }, [tx]);
  if (!tx) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;

  const canUpdate = can(user?.role, "trucks:update");
  const step = NEXT_STEP[tx.status];
  const reg = lk.truck.get(tx.truck_id)?.registration_no;
  const stageIdx = STAGES.findIndex((s) => s.status === tx.status);

  async function advance() {
    if (!step || !tx) return;
    setBusy(true);
    try {
      const patch: Partial<TruckTransaction> = { id: tx.id, [step.field]: new Date().toISOString() };
      // Skipping the yard is allowed: starting service directly also stamps gate-in
      if (step.field === "service_start_at" && !tx.gate_in_at) patch.gate_in_at = patch.service_start_at as string;
      await save("truckTx", patch);
      toast(`${reg}: ${step.label(tx)} ✓`);
    } catch (e) { toast(e instanceof Error ? e.message : "Update failed", "error"); } finally { setBusy(false); }
  }

  async function saveTimes() {
    if (!tx) return;
    const v = Object.fromEntries(Object.entries(edit).map(([k, val]) => [k, fromLocalInput(val)]));
    const order = ["arrived_at", "gate_in_at", "service_start_at", "service_end_at", "exited_at"];
    for (let i = 1; i < order.length; i++) {
      const cur = v[order[i]];
      if (cur && order.slice(0, i).some((p) => v[p] && v[p]! > cur)) return toast(tr("Times must follow the sequence Arrived → Gate in → Start → Complete → Exit"), "error");
      if (cur && i > 1 && !v[order[i - 1]] && order[i] !== "service_start_at") return toast(`Set "${order[i - 1].replace(/_/g, " ")}" first`, "error");
    }
    if (!v.arrived_at) return toast(tr("Arrival time is required"), "error");
    setBusy(true);
    try {
      await save("truckTx", { id: tx.id, ...v, arrived_at: v.arrived_at, notes: notes || null } as Partial<TruckTransaction>);
      toast(tr("Timeline updated"));
    } catch (e) { toast(e instanceof Error ? e.message : "Update failed", "error"); } finally { setBusy(false); }
  }

  return (
    <Modal open={!!tx} onClose={onClose} title={`${reg} · ${tr(tx.operation)}`} wide
      footer={<>
        {can(user?.role, "trucks:delete") && <Button variant="ghost" className="mr-auto text-rose-500" icon={<Trash2 className="h-4 w-4" />}
          onClick={async () => { if (confirm(tr("Delete this truck transaction? This cannot be undone."))) { await remove("truckTx", tx.id); toast(tr("Deleted")); onClose(); } }}>{tr("Delete")}</Button>}
        {canUpdate && <Button variant="secondary" loading={busy} onClick={saveTimes}>{tr("Save changes")}</Button>}
        {canUpdate && step && <Button loading={busy} onClick={advance} icon={<Check className="h-4 w-4" />}>{step.label(tx)}</Button>}
      </>}>
      {/* Stage tracker */}
      <div className="mb-5 flex items-center">
        {STAGES.map((s, i) => (
          <div key={s.status} className="flex flex-1 items-center last:flex-none">
            <motion.div initial={false} animate={{ scale: i === stageIdx ? 1.1 : 1 }}
              className={cn("grid h-9 w-9 place-items-center rounded-full border-2 transition", i <= stageIdx ? "border-glass-500 bg-glass-500 text-white" : "border-steel-300 text-steel-400 dark:border-white/10")}>
              <s.icon className="h-4 w-4" />
            </motion.div>
            {i < STAGES.length - 1 && <div className="mx-1 h-0.5 flex-1 overflow-hidden rounded bg-steel-200 dark:bg-white/10">
              <motion.div className="h-full bg-glass-500" initial={false} animate={{ width: i < stageIdx ? "100%" : "0%" }} transition={{ duration: 0.5 }} /></div>}
          </div>
        ))}
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Info label={tr("Status")}><Badge tone={STATUS_TONE[tx.status]}>{tr(STATUS_LABEL[tx.status])}</Badge></Info>
        <Info label={tr("Waiting")}>{fmtDuration(tx.waiting_minutes ?? (["arrived", "waiting"].includes(tx.status) ? minutesSince(tx.arrived_at, now) : null))}</Info>
        <Info label={tr("Loading / unloading")}>{fmtDuration(tx.service_minutes)}</Info>
        <Info label={tr("Total turnaround")}>{fmtDuration(tx.turnaround_minutes)}</Info>
        <Info label={tr("Driver")}>{tx.driver_name}<div className="muted text-xs">{tx.driver_phone}</div></Info>
        <Info label={tr("Cargo")}>{tx.cargo === "bottles" ? lk.bottle.get(tx.bottle_type_id ?? "")?.name : tx.material_description ?? tx.cargo}</Info>
        <Info label={tr("Quantity")}>{fmtNum(tx.quantity)}</Info>
        <Info label={tr("Order")}>{tx.order_id ? lk.order.get(tx.order_id)?.order_no : "—"}</Info>
      </div>

      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-steel-500">{tr("Timeline")}</h4>
      <div className="grid gap-3 sm:grid-cols-2">
        {[["arrived_at", "Arrived"], ["gate_in_at", "Gate in (waiting)"], ["service_start_at", `${tx.operation} started`], ["service_end_at", `${tx.operation} completed`], ["exited_at", "Exited"]].map(([k, label]) => (
          <Field key={k} label={label}>{(id) => canUpdate
            ? <Input id={id} type="datetime-local" value={edit[k] ?? ""} onChange={(e) => setEdit((s) => ({ ...s, [k]: e.target.value }))} />
            : <div className="input flex items-center">{fmtDateTime((tx as unknown as Record<string, string | null>)[k])}</div>}
          </Field>
        ))}
        <Field label={tr("Notes")} className="sm:col-span-2">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!canUpdate} maxLength={500} />}</Field>
      </div>
    </Modal>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="rounded-xl bg-steel-100/70 p-2.5 dark:bg-white/[0.03]"><div className="muted mb-0.5 text-[11px]">{tr(label)}</div><div className="font-medium">{children}</div></div>;
}
