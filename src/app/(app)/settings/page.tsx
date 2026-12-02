"use client";
import { Check, Database, Moon, RotateCcw, Shield, Sun, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { Badge, Button, Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { fmtDateTime } from "@/lib/dates";
import { can, ROLE_DESCRIPTION, ROLE_LABEL, ROLE_PERMISSIONS, type Permission } from "@/lib/rbac";
import { THRESHOLDS } from "@/lib/rules";
import { useFactory } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import type { Role } from "@/lib/types";

const MODULES: [string, Permission][] = [
  ["Dashboard", "dashboard:view"], ["Register trucks", "trucks:register"], ["Update trucks", "trucks:update"], ["Production", "production:edit"],
  ["Employees", "employees:edit"], ["Attendance", "attendance:edit"], ["Orders", "orders:edit"], ["Analytics", "analytics:view"], ["Reports", "reports:view"], ["Admin settings", "settings:admin"],
];

export default function SettingsPage() {
  const { user } = useAuth();
  const { data, mode, hasDemoData, resetDemo, purgeDemo, save } = useFactory();
  const { theme, toggle } = useTheme();
  const toast = useToast();
  const [audit, setAudit] = useState<{ id: number; table_name: string; action: string; changed_at: string }[] | null>(null);
  const [bt, setBt] = useState({ sku: "", name: "", capacity_ml: "", glass_color: "Flint" });

  useEffect(() => {
    if (mode === "live" && can(user?.role, "settings:admin"))
      supabase().from("audit_log").select("id, table_name, action, changed_at").order("changed_at", { ascending: false }).limit(25).then(({ data: rows }) => setAudit(rows ?? []));
  }, [mode, user]);

  async function addBottle() {
    const cap = Number(bt.capacity_ml);
    if (!bt.sku.trim() || !bt.name.trim() || !Number.isInteger(cap) || cap <= 0) return toast("SKU, name and a capacity in ml are required", "error");
    if (data.bottleTypes.some((b) => b.sku.toLowerCase() === bt.sku.trim().toLowerCase())) return toast("SKU already exists", "error");
    await save("bottleTypes", { sku: bt.sku.trim().toUpperCase(), name: bt.name.trim(), capacity_ml: cap, glass_color: bt.glass_color, weight_g: null, is_active: true });
    setBt({ sku: "", name: "", capacity_ml: "", glass_color: "Flint" });
    toast("Bottle type added");
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Settings" subtitle={`${user?.name} · ${user?.email}`} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Appearance">
          <div className="flex items-center justify-between">
            <div><div className="text-sm font-medium">Theme</div><div className="muted text-xs">Dark mode suits control rooms; light mode is easier outdoors.</div></div>
            <Button variant="secondary" onClick={toggle} icon={theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}>{theme === "dark" ? "Light mode" : "Dark mode"}</Button>
          </div>
        </Card>
        <Card title="Data source" subtitle={mode === "live" ? "Connected to Supabase PostgreSQL with realtime sync" : "Demo mode — browser-only sample data"}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={mode === "live" ? "success" : "warning"}><Database className="h-3 w-3" />{mode === "live" ? "Live database" : "Demo"}</Badge>
            {hasDemoData && <Badge tone="warning">Sample data present</Badge>}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {mode === "demo" && <Button variant="secondary" icon={<RotateCcw className="h-4 w-4" />} onClick={() => { resetDemo(); toast("Demo data regenerated"); }}>Reset demo data</Button>}
            {hasDemoData && can(user?.role, "settings:admin") && (
              <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={async () => {
                if (!confirm("Remove ALL sample/demo records? Real records you entered are kept.")) return;
                try { await purgeDemo(); toast("Demo data removed"); } catch (e) { toast(e instanceof Error ? e.message : "Failed", "error"); }
              }}>Remove demo data</Button>
            )}
          </div>
          <p className="muted mt-3 text-xs">Alert thresholds: truck waiting &gt; {THRESHOLDS.truckWaitMinutes} min · rejection &gt; {THRESHOLDS.rejectionPercent}% · turnaround SLA {THRESHOLDS.truckSlaMinutes} min.</p>
        </Card>
      </div>

      <Card title="Roles & permissions" subtitle="Enforced in the database by Row Level Security — the UI simply mirrors it">
        <div className="scrollbar-thin -mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b border-steel-200 text-left text-xs text-steel-500 dark:border-white/5"><th className="px-5 py-2">Role</th>{MODULES.map(([m]) => <th key={m} className="px-2 py-2 text-center font-medium">{m}</th>)}</tr></thead>
            <tbody>
              {(Object.keys(ROLE_PERMISSIONS) as Role[]).map((r) => (
                <tr key={r} className={`border-b border-steel-100 last:border-0 dark:border-white/[0.04] ${r === user?.role ? "bg-glass-500/5" : ""}`}>
                  <td className="px-5 py-2.5"><div className="flex items-center gap-2 font-medium"><Shield className="h-3.5 w-3.5 text-glass-500" />{ROLE_LABEL[r]}{r === user?.role && <Badge tone="glass">you</Badge>}</div><div className="muted text-xs">{ROLE_DESCRIPTION[r]}</div></td>
                  {MODULES.map(([m, p]) => <td key={m} className="text-center">{ROLE_PERMISSIONS[r].includes(p) ? <Check className="mx-auto h-4 w-4 text-emerald-500" /> : <X className="mx-auto h-4 w-4 text-steel-300 dark:text-steel-700" />}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {can(user?.role, "orders:edit") && (
        <Card title="Bottle catalogue" subtitle={`${data.bottleTypes.length} bottle types`}>
          <div className="mb-4 flex flex-wrap gap-2">{data.bottleTypes.map((b) => <Badge key={b.id} tone="glass">{b.sku} · {b.name}</Badge>)}</div>
          <div className="grid gap-3 sm:grid-cols-5">
            <Field label="SKU">{(id) => <Input id={id} value={bt.sku} onChange={(e) => setBt({ ...bt, sku: e.target.value })} placeholder="BT-250-FL" />}</Field>
            <Field label="Name" className="sm:col-span-2">{(id) => <Input id={id} value={bt.name} onChange={(e) => setBt({ ...bt, name: e.target.value })} />}</Field>
            <Field label="Capacity (ml)">{(id) => <Input id={id} type="number" min={1} value={bt.capacity_ml} onChange={(e) => setBt({ ...bt, capacity_ml: e.target.value })} />}</Field>
            <Field label="Glass colour">{(id) => <Select id={id} value={bt.glass_color} onChange={(e) => setBt({ ...bt, glass_color: e.target.value })}>{["Flint", "Amber", "Green", "Blue", "Opal"].map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
          </div>
          <Button className="mt-3" onClick={addBottle}>Add bottle type</Button>
        </Card>
      )}

      {can(user?.role, "settings:admin") && (
        <Card title="Audit history" subtitle="Every insert, update and delete on operational tables is recorded by a database trigger">
          {mode === "demo" ? <p className="muted text-sm">Audit history is written by PostgreSQL in live mode (table <code>audit_log</code>).</p>
            : !audit ? <p className="muted text-sm">Loading…</p>
            : <ul className="divide-y divide-steel-100 text-sm dark:divide-white/5">{audit.map((a) => <li key={a.id} className="flex justify-between py-2"><span><Badge>{a.action}</Badge> {a.table_name}</span><span className="muted text-xs">{fmtDateTime(a.changed_at)}</span></li>)}</ul>}
        </Card>
      )}
    </div>
  );
}
