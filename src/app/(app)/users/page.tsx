"use client";
import { RefreshCw, ShieldCheck, UserCog } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { Badge, Button, Card, EmptyState, PageHeader, Select } from "@/components/ui";
import { DEMO_ACCOUNTS, useAuth } from "@/lib/auth";
import { fmtDateTime } from "@/lib/dates";
import { cn } from "@/lib/format";
import { ROLE_DESCRIPTION, ROLE_LABEL } from "@/lib/rbac";
import { useFactory } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import type { Role } from "@/lib/types";
import { tr } from "@/lib/i18n";

interface Profile {
  id: string;
  full_name: string | null;
  email: string | null;
  role: Role;
  employee_id: string | null;
  is_active: boolean;
  created_at: string;
}

const ROLES: Role[] = ["admin", "manager", "supervisor", "security", "employee"];

/**
 * Admin-only people management. RLS allows only admins to update profiles and
 * a trigger stops an admin from removing their own admin access.
 */
export default function UsersPage() {
  const { user } = useAuth();
  const { mode, data } = useFactory();
  const toast = useToast();
  const [rows, setRows] = useState<Profile[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "inactive">("all");

  const load = useCallback(async () => {
    if (mode !== "live") return;
    const { data: list, error } = await supabase()
      .from("profiles").select("id, full_name, email, role, employee_id, is_active, created_at").order("created_at", { ascending: false });
    if (error) toast(error.message, "error");
    setRows((list as Profile[]) ?? []);
  }, [mode, toast]);
  useEffect(() => { void load(); }, [load]);

  const linked = useMemo(() => new Set((rows ?? []).map((r) => r.employee_id).filter(Boolean)), [rows]);
  // "Pending" = signed up but not yet given a job: plain employee with no employee record linked
  const isPending = (p: Profile) => p.is_active && p.role === "employee" && !p.employee_id;
  const shown = (rows ?? []).filter((p) => filter === "all" || (filter === "pending" ? isPending(p) : !p.is_active));

  async function update(p: Profile, patch: Partial<Profile>, msg: string) {
    setBusy(p.id);
    const { error } = await supabase().from("profiles").update(patch).eq("id", p.id);
    setBusy(null);
    if (error) return toast(error.message, "error");
    setRows((rs) => rs?.map((r) => (r.id === p.id ? { ...r, ...patch } : r)) ?? null);
    toast(msg);
  }

  if (mode === "demo") {
    return (
      <div className="space-y-5">
        <PageHeader title={tr("Users & access")} subtitle={tr("Who can sign in and what each person can do")} />
        <Card title={tr("Demo accounts")} subtitle={tr("In live mode this page lists everyone who has created an account, and you assign their role here.")}>
          <ul className="space-y-2">{DEMO_ACCOUNTS.map((a) => (
            <li key={a.id} className="flex items-center justify-between rounded-xl bg-steel-100/70 px-3 py-2 dark:bg-white/[0.03]">
              <span className="text-sm">{a.name}</span><Badge tone="glass">{tr(ROLE_LABEL[a.role])}</Badge>
            </li>
          ))}</ul>
        </Card>
      </div>
    );
  }

  const pending = (rows ?? []).filter(isPending).length;

  return (
    <div className="space-y-5">
      <PageHeader title={tr("Users & access")}
        subtitle={tr("People create an account from the login page. Give each person a role and link them to their employee record.")}
        actions={<Button variant="secondary" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()}>{tr("Refresh")}</Button>} />

      <div className="flex flex-wrap gap-2">
        {([["all", tr("Everyone ({n})", { n: rows?.length ?? 0 })], ["pending", tr("Waiting for a role ({n})", { n: pending })], ["inactive", "Access off"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)}
            className={cn("rounded-full px-3 py-1.5 text-xs font-medium transition", filter === k ? "bg-glass-600 text-white" : "bg-steel-100 text-steel-600 hover:bg-steel-200 dark:bg-white/5 dark:text-steel-300")}>{l}</button>
        ))}
      </div>

      <Card>
        {!rows ? <p className="muted py-8 text-center text-sm">{tr("Loading…")}</p> : shown.length === 0 ? (
          <EmptyState icon={<UserCog className="h-5 w-5" />} title={tr("No one here yet")} text={tr("Share the app link. New people choose “Create account” on the login page and appear here.")} />
        ) : (
          <ul className="divide-y divide-steel-100 dark:divide-white/[0.04]">
            {shown.map((p) => {
              const me = p.id === user?.id;
              return (
                <li key={p.id} className={cn("grid gap-3 py-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] md:items-center", !p.is_active && "opacity-60")}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium">{p.full_name ?? p.email}</span>
                      {me && <Badge tone="glass">{tr("you")}</Badge>}
                      {isPending(p) && <Badge tone="warning">{tr("needs a role")}</Badge>}
                      {!p.is_active && <Badge tone="critical">{tr("access off")}</Badge>}
                    </div>
                    <div className="muted truncate text-xs">{p.email} · joined {fmtDateTime(p.created_at)}</div>
                  </div>
                  <div>
                    <Select aria-label={`Role for ${p.full_name ?? p.email}`} value={p.role} disabled={busy === p.id || me}
                      onChange={(e) => update(p, { role: e.target.value as Role }, tr("{name} is now {role}", { name: p.full_name ?? p.email ?? "", role: tr(ROLE_LABEL[e.target.value as Role]) }))}>
                      {ROLES.map((r) => <option key={r} value={r}>{tr(ROLE_LABEL[r])}</option>)}
                    </Select>
                    <p className="muted mt-1 text-[11px]">{tr(ROLE_DESCRIPTION[p.role])}</p>
                  </div>
                  <Select aria-label={`Employee record for ${p.full_name ?? p.email}`} value={p.employee_id ?? ""} disabled={busy === p.id}
                    onChange={(e) => update(p, { employee_id: e.target.value || null }, "Employee record linked")}>
                    <option value="">{tr("No employee record")}</option>
                    {data.employees.filter((x) => x.id === p.employee_id || !linked.has(x.id)).map((x) => (
                      <option key={x.id} value={x.id}>{x.employee_code} · {x.full_name}</option>
                    ))}
                  </Select>
                  <Button size="sm" variant={p.is_active ? "ghost" : "secondary"} disabled={me} loading={busy === p.id}
                    className={p.is_active ? "text-rose-500" : ""}
                    onClick={() => {
                      if (p.is_active && !confirm(tr("Switch off access for {name}? They will be signed out and see nothing until you switch it back on.", { name: p.full_name ?? p.email ?? "" }))) return;
                      void update(p, { is_active: !p.is_active }, p.is_active ? "Access switched off" : "Access switched on");
                    }}>
                    {p.is_active ? "Switch off access" : "Switch on access"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <p className="muted flex items-center gap-1.5 text-xs"><ShieldCheck className="h-3.5 w-3.5" /> {tr("The database enforces these roles. You can’t remove your own admin access, so the factory is never locked out.")}</p>
    </div>
  );
}
