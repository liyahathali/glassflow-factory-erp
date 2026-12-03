"use client";
import { ClipboardList, PackageCheck, Plus, Timer, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { useToast } from "@/components/ui/toast";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Progress, Select, StatCard } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { fmtDay, today } from "@/lib/dates";
import { fmtNum } from "@/lib/format";
import { can } from "@/lib/rbac";
import { useFactory, useLookups } from "@/lib/store";
import type { Order, OrderStatus } from "@/lib/types";
import { tr } from "@/lib/i18n";

const TONE: Record<OrderStatus, "neutral" | "info" | "warning" | "success" | "critical"> = {
  pending: "neutral", in_production: "info", partially_dispatched: "warning", completed: "success", cancelled: "critical",
};

export default function OrdersPage() {
  const { user } = useAuth();
  const { data, save } = useFactory();
  const lk = useLookups();
  const toast = useToast();
  const [status, setStatus] = useState("open");
  const [editing, setEditing] = useState<Order | null | "new">(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const editable = can(user?.role, "orders:edit");

  useEffect(() => {
    if (editing === null) return;
    setErr(null);
    setF(editing === "new"
      ? { order_no: `SO-${Date.now().toString().slice(-6)}`, customer_name: "", bottle_type_id: data.bottleTypes[0]?.id ?? "", quantity: "", due_date: today(), status: "pending" }
      : { order_no: editing.order_no, customer_name: editing.customer_name, bottle_type_id: editing.bottle_type_id, quantity: String(editing.quantity), due_date: editing.due_date ?? "", status: editing.status });
  }, [editing, data.bottleTypes]);

  const open = data.orders.filter((o) => !["completed", "cancelled"].includes(o.status));
  const rows = data.orders.filter((o) => status === "all" || (status === "open" ? open.includes(o) : o.status === status))
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
  const overdue = open.filter((o) => o.due_date && o.due_date < today());

  async function submit() {
    const qty = Number(f.quantity);
    if (!f.order_no?.trim() || !f.customer_name?.trim()) return setErr(tr("Order number and customer are required."));
    if (!Number.isInteger(qty) || qty <= 0) return setErr(tr("Quantity must be a whole number above 0."));
    if (data.orders.some((o) => o.order_no === f.order_no.trim() && o.id !== (editing as Order)?.id)) return setErr(tr("Order number already exists."));
    try {
      await save("orders", { id: editing === "new" ? undefined : (editing as Order).id, order_no: f.order_no.trim(), customer_name: f.customer_name.trim(),
        bottle_type_id: f.bottle_type_id, quantity: qty, due_date: f.due_date || null, status: f.status as OrderStatus,
        ...(editing === "new" ? { dispatched_qty: 0 } : {}) });
      toast(tr("Order saved"));
      setEditing(null);
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not save"); }
  }

  const columns: Column<Order>[] = [
    { key: "no", header: "Order", cell: (o) => <span className="font-mono font-medium">{o.order_no}</span>, sort: (o) => o.order_no },
    { key: "cust", header: "Customer", cell: (o) => o.customer_name, sort: (o) => o.customer_name },
    { key: "model", header: "Bottle", cell: (o) => lk.bottle.get(o.bottle_type_id)?.name, hideOnMobile: true },
    { key: "qty", header: "Ordered", cell: (o) => <span className="kpi-num">{fmtNum(o.quantity)}</span>, sort: (o) => o.quantity, className: "text-right" },
    { key: "prog", header: "Dispatched", cell: (o) => <div className="flex w-40 items-center gap-2"><Progress value={o.dispatched_qty} max={o.quantity} tone="glass" className="h-1.5" /><span className="kpi-num text-xs">{Math.round((o.dispatched_qty / o.quantity) * 100)}%</span></div>, sort: (o) => o.dispatched_qty / o.quantity },
    { key: "due", header: "Due", cell: (o) => <span className={o.due_date && o.due_date < today() && open.includes(o) ? "text-rose-500" : ""}>{o.due_date ? fmtDay(o.due_date) : "—"}</span>, sort: (o) => o.due_date ?? "" },
    { key: "st", header: "Status", cell: (o) => <Badge tone={TONE[o.status]}>{tr(o.status.replace("_", " "))}</Badge> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title={tr("Customer orders")} subtitle={tr("Dispatched quantity updates automatically when a linked truck completes loading")}
        actions={editable && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing("new")}>{tr("New order")}</Button>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label={tr("Open orders")} value={open.length} icon={<ClipboardList className="h-4 w-4" />} tone="molten" />
        <StatCard label={tr("Bottles to dispatch")} value={open.reduce((s, o) => s + o.quantity - o.dispatched_qty, 0)} icon={<Truck className="h-4 w-4" />} tone="glass" />
        <StatCard label={tr("Overdue")} value={overdue.length} icon={<Timer className="h-4 w-4" />} tone="rose" />
        <StatCard label={tr("Completed")} value={data.orders.filter((o) => o.status === "completed").length} icon={<PackageCheck className="h-4 w-4" />} tone="emerald" />
      </div>
      <Card>
        <DataTable rows={rows} columns={columns} onRowClick={editable ? (o) => setEditing(o) : undefined}
          search={(o) => `${o.order_no} ${o.customer_name} ${lk.bottle.get(o.bottle_type_id)?.name}`}
          toolbar={<Select aria-label={tr("Order status")} className="w-52" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">{tr("Open orders")}</option><option value="all">{tr("All orders")}</option>
            {Object.keys(TONE).map((s) => <option key={s} value={s}>{tr(s.replace("_", " "))}</option>)}
          </Select>}
          mobileCard={(o) => <div><div className="flex justify-between"><span className="font-mono text-sm font-medium">{o.order_no}</span><Badge tone={TONE[o.status]}>{tr(o.status.replace("_", " "))}</Badge></div>
            <div className="muted text-xs">{o.customer_name} · due {o.due_date ? fmtDay(o.due_date) : "—"}</div><Progress value={o.dispatched_qty} max={o.quantity} tone="glass" className="mt-2 h-1.5" /></div>} />
      </Card>
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "New order" : "Edit order"}
        footer={<><Button variant="secondary" onClick={() => setEditing(null)}>{tr("Cancel")}</Button><Button onClick={submit}>{tr("Save")}</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Order number")}>{(id) => <Input id={id} className="font-mono" value={f.order_no ?? ""} onChange={(e) => setF({ ...f, order_no: e.target.value })} />}</Field>
          <Field label={tr("Customer")}>{(id) => <Input id={id} value={f.customer_name ?? ""} onChange={(e) => setF({ ...f, customer_name: e.target.value })} />}</Field>
          <Field label={tr("Bottle type")}>{(id) => <Select id={id} value={f.bottle_type_id ?? ""} onChange={(e) => setF({ ...f, bottle_type_id: e.target.value })}>{data.bottleTypes.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>}</Field>
          <Field label={tr("Quantity")}>{(id) => <Input id={id} type="number" min={1} value={f.quantity ?? ""} onChange={(e) => setF({ ...f, quantity: e.target.value })} />}</Field>
          <Field label={tr("Due date")}>{(id) => <Input id={id} type="date" value={f.due_date ?? ""} onChange={(e) => setF({ ...f, due_date: e.target.value })} />}</Field>
          <Field label={tr("Status")}>{(id) => <Select id={id} value={f.status ?? "pending"} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.keys(TONE).map((s) => <option key={s} value={s}>{tr(s.replace("_", " "))}</option>)}</Select>}</Field>
        </div>
        {err && <p className="mt-3 text-sm text-rose-500" role="alert">{err}</p>}
      </Modal>
    </div>
  );
}
