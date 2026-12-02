# Architecture

```
┌──────────────── Clients ────────────────┐        ┌──────────────── Supabase ────────────────┐
│ Desktop browser   Mobile browser         │        │ Auth (email/password, JWT)               │
│ Android PWA       iOS PWA (home screen)  │ HTTPS  │ PostgREST API  ──► PostgreSQL 15+         │
│                                          │◄──────►│   • tables + GENERATED columns (formulas) │
│ Next.js 14 (App Router, React 18)        │  WSS   │   • triggers: status, notifications,      │
│  ├ AuthProvider   (session + role)       │◄──────►│     order roll-up, audit log              │
│  ├ FactoryProvider (data, save, realtime)│        │   • RLS policies per role                 │
│  ├ useMetrics / useSeries (KPIs, charts) │        │   • analytics views (security_invoker)    │
│  └ Pages: dashboard, trucks, production, │        │ Realtime (postgres_changes)               │
│    employees, orders, analytics, reports │        │ pg_cron → check_truck_wait_alerts()       │
└──────────────────────────────────────────┘        └───────────────────────────────────────────┘
```

## Key decisions

| Decision | Why |
|---|---|
| **Formulas live in the database** (generated columns, triggers, views) | Every client — web, phone, future integrations — gets identical numbers; nothing can be "forgotten" by one screen. |
| **Same formulas mirrored in `src/lib/calculations.ts`** with unit tests | Demo mode works offline, forms preview results before saving, and tests pin the definitions. |
| **RLS as the security boundary** | The anon key is public by design; policies decide what each role can read/write. The UI's `rbac.ts` only hides what RLS would refuse anyway. |
| **One shared backend + Realtime** | A security guard registering a truck at the gate appears on the manager's dashboard immediately. |
| **PWA instead of a separate React Native app** | One codebase, one deploy, offline shell, home-screen install on Android & iOS. Native wrapping via Capacitor remains possible (docs/MOBILE.md). |
| **Demo mode, not a fake feed** | The spec forbids fabricated real-time data. Sample rows are flagged `is_demo`, labelled in the UI and in exports, and purgeable. |
| **Client-side aggregation over a 120-day window** | A factory produces hundreds—not millions—of rows a day; aggregating in the browser keeps filters instant. For multi-year history, switch charts to the SQL views (`v_daily_*`). |

## Data flow for a write

1. User submits a form → zod validation in the browser.
2. `save(table, row)` strips generated columns and calls Supabase `insert/update … select()`.
3. PostgreSQL checks RLS + CHECK constraints, computes generated columns, runs triggers (status, notifications, order roll-up, audit).
4. The returned row (with computed values) updates local state; Realtime broadcasts the change and any new notifications to every other client.

## Factory effectiveness (OEE)

```
availability = 1 − downtime minutes ÷ (active lines × 1440 × days)
performance  = min(actual ÷ target, 1)
quality      = accepted ÷ actual
effectiveness = availability × performance × quality
```

## Notification rules

| Event | Source | Roles |
|---|---|---|
| New truck arrival | insert on `truck_transactions` | admin, manager, security, supervisor |
| Truck waiting too long | `check_truck_wait_alerts()` (pg_cron) + live client check | admin, manager, security, supervisor |
| Loading/unloading completed | `service_end_at` set | admin, manager, security |
| Target achieved / below target | production run closed | admin, manager, supervisor |
| High rejection | rejection % crosses threshold | admin, manager, supervisor |
| Attendance issue | status absent / late | admin, manager, supervisor |
| Machine downtime | insert on `machine_downtime` (+ live "still down") | admin, manager, supervisor |
