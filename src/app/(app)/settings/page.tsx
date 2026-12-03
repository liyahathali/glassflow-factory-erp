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
import { DeveloperCredit, LanguageToggle, tr } from "@/lib/i18n";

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
    if (!bt.sku.trim() || !bt.name.trim() || !Number.isInteger(cap) || cap <= 0) return toast(tr("SKU, name and a capacity in ml are required"), "error");
    if (data.bottleTypes.some((b) => b.sku.toLowerCase() === bt.sku.trim().toLowerCase())) return toast(tr("SKU already exists"), "error");
    await save("bottleTypes", { sku: bt.sku.trim().toUpperCase(), name: bt.name.trim(), capacity_ml: cap, glass_color: bt.glass_color, weight_g: null, is_active: true });
    setBt({ sku: "", name: "", capacity_ml: "", glass_color: "Flint" });
    toast(tr("Bottle type added"));
  }

  return (
    <div className="space-y-5">
      <PageHeader title={tr("Settings")} subtitle={`${user?.name} · ${user?.email}`} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={tr("Appearance")}>
          <div className="flex items-center justify-between">
            <div><div className="text-sm font-medium">{tr("Theme")}</div><div className="muted text-xs">{tr("Dark mode suits control rooms; light mode is easier outdoors.")}</div></div>
            <Button variant="secondary" onClick={toggle} icon={theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}>{theme === "dark" ? tr("Light mode") : tr("Dark mode")}</Button>
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-steel-200/70 pt-4 dark:border-white/5">
            <div><div className="text-sm font-medium">{tr("Language")}</div><div className="muted text-xs">{tr("Choose English or Tamil for menus and pages.")}</div></div>
            <LanguageToggle />
          </div>
          <div className="mt-4 border-t border-steel-200/70 pt-4 dark:border-white/5">
            <div className="text-sm font-medium">{tr("About")}</div>
            <div className="muted text-xs">GlassFlow Factory ERP</div>
            <DeveloperCredit className="mt-1 text-xs" />
          </div>
        </Card>
        <Card title={tr("Data source")} subtitle={mode === "live" ? "Connected to Supabase PostgreSQL with realtime sync" : "Demo mode — browser-only sample data"}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={mode === "live" ? "success" : "warning"}><Database className="h-3 w-3" />{mode === "live" ? "Live database" : "Demo"}</Badge>
            {hasDemoData && <Badge tone="warning">{tr("Sample data present")}</Badge>}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {mode === "demo" && <Button variant="secondary" icon={<RotateCcw className="h-4 w-4" />} onClick={() => { resetDemo(); toast(tr("Demo data regenerated")); }}>{tr("Reset demo data")}</Button>}
            {hasDemoData && can(user?.role, "settings:admin") && (
              <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={async () => {
                if (!confirm(tr("Remove ALL sample/demo records? Real records you entered are kept."))) return;
                try { await purgeDemo(); toast(tr("Demo data removed")); } catch (e) { toast(e instanceof Error ? e.message : "Failed", "error"); }
              }}>{tr("Remove demo data")}</Button>
            )}
          </div>
          <p className="muted mt-3 text-xs">{tr("Alert thresholds: truck waiting > {w} min · rejection > {r}% · turnaround SLA {s} min.", { w: THRESHOLDS.truckWaitMinutes, r: THRESHOLDS.rejectionPercent, s: THRESHOLDS.truckSlaMinutes })}</p>
        </Card>
      </div>

      <Card title={tr("Roles & permissions")} subtitle={tr("Enforced in the database by Row Level Security — the UI simply mirrors it")}>
        <div className="scrollbar-thin -mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b border-steel-200 text-left text-xs text-steel-500 dark:border-white/5"><th className="px-5 py-2">{tr("Role")}</th>{MODULES.map(([m]) => <th key={m} className="px-2 py-2 text-center font-medium">{tr(m)}</th>)}</tr></thead>
            <tbody>
              {(Object.keys(ROLE_PERMISSIONS) as Role[]).map((r) => (
                <tr key={r} className={`border-b border-steel-100 last:border-0 dark:border-white/[0.04] ${r === user?.role ? "bg-glass-500/5" : ""}`}>
                  <td className="px-5 py-2.5"><div className="flex items-center gap-2 font-medium"><Shield className="h-3.5 w-3.5 text-glass-500" />{tr(ROLE_LABEL[r])}{r === user?.role && <Badge tone="glass">{tr("you")}</Badge>}</div><div className="muted text-xs">{tr(ROLE_DESCRIPTION[r])}</div></td>
                  {MODULES.map(([m, p]) => <td key={m} className="text-center">{ROLE_PERMISSIONS[r].includes(p) ? <Check className="mx-auto h-4 w-4 text-emerald-500" /> : <X className="mx-auto h-4 w-4 text-steel-300 dark:text-steel-700" />}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {can(user?.role, "orders:edit") && (
        <Card title={tr("Bottle catalogue")} subtitle={tr("{n} bottle types", { n: data.bottleTypes.length })}>
          <div className="mb-4 flex flex-wrap gap-2">{data.bottleTypes.map((b) => <Badge key={b.id} tone="glass">{b.sku} · {b.name}</Badge>)}</div>
          <div className="grid gap-3 sm:grid-cols-5">
            <Field label={tr("SKU")}>{(id) => <Input id={id} value={bt.sku} onChange={(e) => setBt({ ...bt, sku: e.target.value })} placeholder={tr("BT-250-FL")} />}</Field>
            <Field label={tr("Name")} className="sm:col-span-2">{(id) => <Input id={id} value={bt.name} onChange={(e) => setBt({ ...bt, name: e.target.value })} />}</Field>
            <Field label={tr("Capacity (ml)")}>{(id) => <Input id={id} type="number" min={1} value={bt.capacity_ml} onChange={(e) => setBt({ ...bt, capacity_ml: e.target.value })} />}</Field>
            <Field label={tr("Glass colour")}>{(id) => <Select id={id} value={bt.glass_color} onChange={(e) => setBt({ ...bt, glass_color: e.target.value })}>{["Flint", "Amber", "Green", "Blue", "Opal"].map((c) => <option key={c}>{c}</option>)}</Select>}</Field>
          </div>
          <Button className="mt-3" onClick={addBottle}>{tr("Add bottle type")}</Button>
        </Card>
      )}

      {can(user?.role, "settings:admin") && (
        <Card title={tr("Audit history")} subtitle={tr("Every insert, update and delete on operational tables is recorded by a database trigger")}>
          {mode === "demo" ? <p className="muted text-sm">{tr("Audit history is written by PostgreSQL in live mode (table")} <code>{tr("audit_log")}</code>).</p>
            : !audit ? <p className="muted text-sm">{tr("Loading…")}</p>
            : <ul className="divide-y divide-steel-100 text-sm dark:divide-white/5">{audit.map((a) => <li key={a.id} className="flex justify-between py-2"><span><Badge>{a.action}</Badge> {a.table_name}</span><span className="muted text-xs">{fmtDateTime(a.changed_at)}</span></li>)}</ul>}
        </Card>
      )}
    </div>
  );
}
