"use client";
import { ArrowDownToLine, ArrowUpFromLine, CheckCircle2, Clock, Plus, Timer, Truck as TruckIcon, Warehouse } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { FilterBar, defaultFilters, type Filters } from "@/components/ui/filter-bar";
import { TruckDetail, TruckForm } from "@/components/trucks/truck-forms";
import { STATUS_LABEL, STATUS_TONE, TruckPipeline } from "@/components/trucks/pipeline";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge, Button, Card, PageHeader, Select, StatCard } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { dayOf, fmtDateTime, fmtDuration, inRange, minutesSince } from "@/lib/dates";
import { fmtNum, fmtPct } from "@/lib/format";
import { useMetrics } from "@/lib/metrics";
import { can } from "@/lib/rbac";
import { useFactory, useLookups } from "@/lib/store";
import type { TruckTransaction } from "@/lib/types";

function TrucksInner() {
  const { user } = useAuth();
  const { data, now } = useFactory();
  const lk = useLookups();
  const params = useSearchParams();
  const [filters, setFilters] = useState<Filters>(defaultFilters("today"));
  const [status, setStatus] = useState("all");
  const [op, setOp] = useState("all");
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const m = useMetrics(filters.range);

  useEffect(() => { if (params.get("new") === "1" && can(user?.role, "trucks:register")) setCreating(true); }, [params, user]);

  const inYard = data.truckTx.filter((t) => t.status !== "exited");
  const pipelineTxs = useMemo(
    () => data.truckTx.filter((t) => t.status !== "exited" || inRange(dayOf(t.arrived_at), filters.range)),
    [data.truckTx, filters.range],
  );
  const rows = useMemo(() => m.truckTx
    .filter((t) => (status === "all" || t.status === status) && (op === "all" || t.operation === op))
    .sort((a, b) => b.arrived_at.localeCompare(a.arrived_at)), [m.truckTx, status, op]);

  const selectedTx = selected ? data.truckTx.find((t) => t.id === selected) ?? null : null;

  const columns: Column<TruckTransaction>[] = [
    { key: "reg", header: "Truck", cell: (t) => <span className="font-mono font-medium">{lk.truck.get(t.truck_id)?.registration_no}</span>, sort: (t) => lk.truck.get(t.truck_id)?.registration_no ?? "" },
    { key: "driver", header: "Driver", cell: (t) => <div><div>{t.driver_name}</div><div className="muted text-xs">{t.driver_phone ?? ""}</div></div>, hideOnMobile: true },
    { key: "op", header: "Operation", cell: (t) => <Badge tone={t.operation === "loading" ? "glass" : "warning"}>{t.operation === "loading" ? <ArrowUpFromLine className="h-3 w-3" /> : <ArrowDownToLine className="h-3 w-3" />}{t.operation}</Badge> },
    { key: "cargo", header: "Cargo", cell: (t) => t.cargo === "bottles" ? lk.bottle.get(t.bottle_type_id ?? "")?.name : t.material_description ?? t.cargo, hideOnMobile: true },
    { key: "qty", header: "Quantity", cell: (t) => <span className="kpi-num">{fmtNum(t.quantity)}</span>, sort: (t) => t.quantity, className: "text-right" },
    { key: "arr", header: "Arrived", cell: (t) => fmtDateTime(t.arrived_at), sort: (t) => t.arrived_at },
    { key: "wait", header: "Waiting", cell: (t) => {
      const live = t.waiting_minutes ?? (t.status === "arrived" || t.status === "waiting" ? minutesSince(t.arrived_at, now) : null);
      return <span className="kpi-num">{fmtDuration(live)}</span>;
    }, sort: (t) => t.waiting_minutes ?? 0 },
    { key: "tat", header: "Turnaround", cell: (t) => <span className="kpi-num">{fmtDuration(t.turnaround_minutes)}</span>, sort: (t) => t.turnaround_minutes ?? 0, hideOnMobile: true },
    { key: "status", header: "Status", cell: (t) => <Badge tone={STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</Badge>, sort: (t) => t.status },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title="Truck management" subtitle="Gate entry, loading / unloading and exit — waiting and processing times are calculated automatically."
        actions={<>
          <FilterBar value={filters} onChange={setFilters} showDepartment={false} />
          {can(user?.role, "trucks:register") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>Register arrival</Button>}
        </>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <StatCard label="Trucks (period)" value={m.trucks.arrivals} icon={<TruckIcon className="h-4 w-4" />} tone="violet" />
        <StatCard label="Inside now" value={inYard.length} icon={<Warehouse className="h-4 w-4" />} tone="steel" live />
        <StatCard label="Completed" value={m.trucks.completed} icon={<CheckCircle2 className="h-4 w-4" />} tone="emerald" hint={fmtPct(m.trucks.completionRate, 0) + " of arrivals"} />
        <StatCard label="Bottles loaded" value={m.trucks.bottlesLoaded} icon={<ArrowUpFromLine className="h-4 w-4" />} tone="glass" />
        <StatCard label="Bottles unloaded" value={m.trucks.bottlesUnloaded} icon={<ArrowDownToLine className="h-4 w-4" />} tone="molten" />
        <StatCard label="Avg waiting" value={m.trucks.avgWait} format={(n) => fmtDuration(n)} icon={<Clock className="h-4 w-4" />} tone="molten" />
        <StatCard label="Avg processing" value={m.trucks.avgTurnaround} format={(n) => fmtDuration(n)} icon={<Timer className="h-4 w-4" />} tone="glass" hint={`${fmtPct(m.trucks.slaCompliance, 0)} within 90-min SLA`} />
      </div>

      <Card title="Yard movement" subtitle="Tap a truck to update its stage — it moves along the pipeline automatically">
        <TruckPipeline txs={pipelineTxs} onSelect={(t) => setSelected(t.id)} />
      </Card>

      <Card title="Truck transactions" subtitle={`${fmtNum(m.trucks.totalTransported)} units transported (completed trips)`}>
        <DataTable rows={rows} columns={columns} onRowClick={(t) => setSelected(t.id)}
          search={(t) => `${lk.truck.get(t.truck_id)?.registration_no} ${t.driver_name} ${t.driver_phone ?? ""} ${t.material_description ?? ""}`}
          toolbar={<div className="flex gap-2">
            <Select aria-label="Status filter" className="w-40" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Select aria-label="Operation filter" className="w-44" value={op} onChange={(e) => setOp(e.target.value)}>
              <option value="all">All operations</option><option value="loading">Loading</option><option value="unloading">Unloading</option>
            </Select>
          </div>}
          empty="No trucks in this period"
          mobileCard={(t) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono text-sm font-medium">{lk.truck.get(t.truck_id)?.registration_no}</div>
                <div className="muted truncate text-xs">{t.operation} · {fmtNum(t.quantity)} · {fmtDateTime(t.arrived_at)}</div>
              </div>
              <Badge tone={STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</Badge>
            </div>
          )} />
      </Card>

      <TruckForm open={creating} onClose={() => setCreating(false)} />
      <TruckDetail tx={selectedTx} onClose={() => setSelected(null)} />
    </div>
  );
}

export default function TrucksPage() {
  return <Suspense><TrucksInner /></Suspense>;
}
