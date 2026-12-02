"use client";
/**
 * FactoryProvider — single source of truth for the UI.
 *
 *  • Live mode  (Supabase env vars set): reads/writes PostgreSQL, RLS enforces
 *    roles, triggers compute derived columns + notifications, and Realtime keeps
 *    every open browser / installed app in sync.
 *  • Demo mode  (no env vars): clearly-labelled sample data in localStorage,
 *    with the same formulas and notification rules applied in TypeScript.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { subDays } from "date-fns";
import {
  computeAttendance, computeDowntime, computeProduction, computeTruck, computeWorkLog,
} from "./calculations";
import { generateDemoData, isDemoDataset } from "./demo-data";
import { dayOf, today, ymd } from "./dates";
import { uid } from "./format";
import { liveAlerts, notificationsForChange } from "./rules";
import { isLiveMode, supabase } from "./supabase";
import {
  GENERATED_COLUMNS, TABLES, type AppNotification, type Dataset, type Order, type Role, type TableKey,
  type TruckTransaction,
} from "./types";

type Row<K extends TableKey> = Dataset[K][number];
type Draft<K extends TableKey> = Partial<Row<K>> & { id?: string };

interface FactoryContext {
  data: Dataset;
  mode: "demo" | "live";
  hasDemoData: boolean;
  loading: boolean;
  error: string | null;
  now: Date;
  save: <K extends TableKey>(table: K, row: Draft<K>) => Promise<Row<K>>;
  remove: <K extends TableKey>(table: K, id: string) => Promise<void>;
  notificationsFor: (role: Role | undefined) => (AppNotification & { read: boolean })[];
  markRead: (ids: string[]) => Promise<void>;
  resetDemo: () => void;
  purgeDemo: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<FactoryContext | null>(null);
const STORAGE_KEY = "glassflow.demo.v1";
const EMPTY: Dataset = {
  departments: [], shifts: [], lines: [], machines: [], bottleTypes: [], employees: [], attendance: [],
  production: [], workLogs: [], downtime: [], orders: [], trucks: [], truckTx: [], notifications: [], readNotificationIds: [],
};

/** Apply the same derived-column logic PostgreSQL uses */
function derive<K extends TableKey>(table: K, row: Row<K>): Row<K> {
  switch (table) {
    case "production": return computeProduction(row as never) as Row<K>;
    case "truckTx": return computeTruck(row as never) as Row<K>;
    case "attendance": return computeAttendance(row as never) as Row<K>;
    case "downtime": return computeDowntime(row as never) as Row<K>;
    case "workLogs": return computeWorkLog(row as never) as Row<K>;
    default: return row;
  }
}

function strip<K extends TableKey>(table: K, row: Record<string, unknown>) {
  const out = { ...row };
  for (const c of [...(GENERATED_COLUMNS[table] ?? []), "created_at", "updated_at"]) delete out[c];
  return out;
}

/** Notifications for today's sample activity, so the demo inbox isn't empty */
function seedDemoNotifications(d: Dataset): AppNotification[] {
  const t = today();
  const items: AppNotification[] = [];
  const stamp = (ns: AppNotification[], at: string | null) => ns.map((n) => ({ ...n, created_at: at ?? n.created_at }));
  d.truckTx.filter((x) => dayOf(x.arrived_at) === t).forEach((x) => {
    items.push(...stamp(notificationsForChange("truckTx", undefined, { ...x, service_end_at: null }, d), x.arrived_at));
    if (x.service_end_at) items.push(...stamp(notificationsForChange("truckTx", { ...x, service_end_at: null }, x, d), x.service_end_at));
  });
  d.production.filter((p) => p.production_date === t).forEach((p) =>
    items.push(...stamp(notificationsForChange("production", undefined, p, d), p.end_time ?? p.start_time)));
  d.downtime.filter((x) => dayOf(x.started_at) === t).forEach((x) =>
    items.push(...stamp(notificationsForChange("downtime", undefined, x, d), x.started_at)));
  d.attendance.filter((a) => a.work_date === t && (a.status === "absent" || a.status === "late")).slice(0, 4).forEach((a) =>
    items.push(...stamp(notificationsForChange("attendance", undefined, a, d), a.check_in)));
  return items.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 30);
}

function loadDemo(): Dataset {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as Dataset & { generatedOn?: string };
      // Regenerate if the sample was created on an earlier day so "today" stays meaningful
      if (parsed.generatedOn === today()) return parsed;
    }
  } catch { /* corrupted storage → regenerate */ }
  const d = generateDemoData();
  d.notifications = seedDemoNotifications(d);
  return d;
}

async function fetchAll(table: string, filter?: { column: string; from: string }) {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    let q = supabase().from(table).select("*").range(from, from + 999);
    if (filter) q = q.gte(filter.column, filter.from);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export function FactoryProvider({ children }: { children: ReactNode }) {
  const mode: "demo" | "live" = isLiveMode ? "live" : "demo";
  const [data, setData] = useState<Dataset>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const dataRef = useRef(data);
  dataRef.current = data;

  // Tick every 30 s so waiting times and time-based alerts stay current
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === "demo") {
        setData(loadDemo());
      } else {
        const since = ymd(subDays(new Date(), 120));
        const sinceTs = subDays(new Date(), 120).toISOString();
        const filters: Partial<Record<TableKey, { column: string; from: string }>> = {
          attendance: { column: "work_date", from: since }, production: { column: "production_date", from: since },
          workLogs: { column: "work_date", from: since }, downtime: { column: "started_at", from: sinceTs },
          truckTx: { column: "arrived_at", from: sinceTs }, notifications: { column: "created_at", from: subDays(new Date(), 14).toISOString() },
        };
        const keys = Object.keys(TABLES) as TableKey[];
        const results = await Promise.all(keys.map((k) => fetchAll(TABLES[k], filters[k]).catch(() => [])));
        const next = { ...EMPTY } as Dataset;
        keys.forEach((k, i) => ((next as unknown as Record<string, unknown[]>)[k] = results[i]));
        const { data: reads } = await supabase().from("notification_reads").select("notification_id");
        next.readNotificationIds = (reads ?? []).map((r) => r.notification_id as string);
        setData(next);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => { void refresh(); }, [refresh]);

  // Persist demo data
  useEffect(() => {
    if (mode !== "demo" || loading) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, generatedOn: today() }));
    } catch { /* storage full – keep in memory */ }
  }, [data, mode, loading]);

  // Live: Realtime keeps website + mobile app in sync
  useEffect(() => {
    if (mode !== "live") return;
    const byTable = Object.fromEntries(Object.entries(TABLES).map(([k, v]) => [v, k as TableKey]));
    const channel = supabase()
      .channel("factory-changes")
      .on("postgres_changes", { event: "*", schema: "public" }, (payload) => {
        const key = byTable[payload.table];
        if (!key) return;
        setData((d) => {
          const list = d[key] as { id: string }[];
          if (payload.eventType === "DELETE") {
            const id = (payload.old as { id: string }).id;
            return { ...d, [key]: list.filter((r) => r.id !== id) };
          }
          const row = payload.new as { id: string };
          const exists = list.some((r) => r.id === row.id);
          return { ...d, [key]: exists ? list.map((r) => (r.id === row.id ? row : r)) : [row, ...list] };
        });
      })
      .subscribe();
    return () => { void supabase().removeChannel(channel); };
  }, [mode]);

  const save = useCallback(async <K extends TableKey>(table: K, draft: Draft<K>): Promise<Row<K>> => {
    const current = dataRef.current;
    const list = current[table] as Row<K>[];
    const before = draft.id ? list.find((r) => (r as { id: string }).id === draft.id) : undefined;

    if (mode === "live") {
      const payload = strip(table, { ...(before ?? {}), ...draft } as Record<string, unknown>);
      const q = before
        ? supabase().from(TABLES[table]).update(payload).eq("id", draft.id!).select().single()
        : supabase().from(TABLES[table]).insert(payload).select().single();
      const { data: saved, error: err } = await q;
      if (err) throw new Error(err.message);
      setData((d) => {
        const l = d[table] as Row<K>[];
        const exists = l.some((r) => (r as { id: string }).id === (saved as { id: string }).id);
        return { ...d, [table]: exists ? l.map((r) => ((r as { id: string }).id === saved.id ? saved : r)) : [saved, ...l] };
      });
      return saved as Row<K>;
    }

    // Demo mode: derive, then mirror the database triggers
    const nowIso = new Date().toISOString();
    const row = derive(table, {
      ...(before ?? { created_at: nowIso, is_demo: false }),
      ...draft,
      id: draft.id ?? uid(),
      updated_at: nowIso,
    } as Row<K>);
    const notes = notificationsForChange(table, before, row, current);

    setData((d) => {
      const l = d[table] as Row<K>[];
      let next: Dataset = {
        ...d,
        [table]: before ? l.map((r) => ((r as { id: string }).id === (row as { id: string }).id ? row : r)) : [row, ...l],
        notifications: [...notes, ...d.notifications].slice(0, 200),
      };
      // Order dispatch roll-up (mirror of after_truck_change trigger)
      if (table === "truckTx") {
        const tx = row as TruckTransaction, prev = before as TruckTransaction | undefined;
        if (tx.operation === "loading" && tx.order_id && tx.service_end_at && !prev?.service_end_at) {
          next = {
            ...next,
            orders: next.orders.map((o): Order => {
              if (o.id !== tx.order_id) return o;
              const dispatched = o.dispatched_qty + tx.quantity;
              return { ...o, dispatched_qty: dispatched, status: dispatched >= o.quantity ? "completed" : "partially_dispatched" };
            }),
          };
        }
      }
      return next;
    });
    return row;
  }, [mode]);

  const remove = useCallback(async <K extends TableKey>(table: K, id: string) => {
    if (mode === "live") {
      const { error: err } = await supabase().from(TABLES[table]).delete().eq("id", id);
      if (err) throw new Error(err.message);
    }
    setData((d) => ({ ...d, [table]: (d[table] as { id: string }[]).filter((r) => r.id !== id) }));
  }, [mode]);

  const notificationsFor = useCallback((role: Role | undefined) => {
    if (!role) return [];
    const all = [...liveAlerts(data, now), ...data.notifications]
      .filter((n) => n.target_roles.includes(role))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const read = new Set(data.readNotificationIds);
    return all.map((n) => ({ ...n, read: read.has(n.id) }));
  }, [data, now]);

  const markRead = useCallback(async (ids: string[]) => {
    setData((d) => ({ ...d, readNotificationIds: Array.from(new Set([...d.readNotificationIds, ...ids])) }));
    if (mode === "live") {
      const { data: u } = await supabase().auth.getUser();
      const persistable = ids.filter((id) => !id.startsWith("live-"));
      if (u.user && persistable.length)
        await supabase().from("notification_reads").upsert(persistable.map((id) => ({ notification_id: id, user_id: u.user!.id })));
    }
  }, [mode]);

  const resetDemo = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    void refresh();
  }, [refresh]);

  const purgeDemo = useCallback(async () => {
    if (mode === "live") {
      const { error: err } = await supabase().rpc("purge_demo_data");
      if (err) throw new Error(err.message);
      await refresh();
    } else {
      // Keep master data, drop every sample operational record
      const real = <T extends { is_demo?: boolean }>(xs: T[]) => xs.filter((x) => !x.is_demo);
      setData((d) => ({
        ...d, employees: real(d.employees), attendance: real(d.attendance), production: real(d.production),
        workLogs: real(d.workLogs), downtime: real(d.downtime), orders: real(d.orders), trucks: real(d.trucks),
        truckTx: real(d.truckTx), notifications: [], readNotificationIds: [],
      }));
    }
  }, [mode, refresh]);

  const value = useMemo<FactoryContext>(() => ({
    data, mode, hasDemoData: isDemoDataset(data), loading, error, now, save, remove,
    notificationsFor, markRead, resetDemo, purgeDemo, refresh,
  }), [data, mode, loading, error, now, save, remove, notificationsFor, markRead, resetDemo, purgeDemo, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFactory() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useFactory must be used inside <FactoryProvider>");
  return c;
}

/** Lookup helpers (memoised per dataset) */
export function useLookups() {
  const { data } = useFactory();
  return useMemo(() => {
    const map = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));
    return {
      dept: map(data.departments), shift: map(data.shifts), line: map(data.lines), machine: map(data.machines),
      bottle: map(data.bottleTypes), employee: map(data.employees), truck: map(data.trucks), order: map(data.orders),
    };
  }, [data]);
}
