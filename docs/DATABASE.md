# Database design

Migrations: `supabase/migrations/` (apply in order). Tested on PostgreSQL 16 by `scripts/test-migrations.sh`.

## Entity overview

```
departments ─┬─< production_lines ─< machines ─< machine_downtime
             └─< employees >─ shifts
                    │  └── profiles (1:1 auth.users, role)
                    ├─< attendance       (unique employee + day)
                    └─< work_logs ──> production_records
bottle_types ─┬─< production_records >─ production_lines, shifts
              ├─< orders ─< truck_transactions
              └─< truck_transactions >─ trucks
notifications ─< notification_reads >─ auth.users
audit_log (written by trigger on every operational table)
factory_settings (thresholds)
```

## Tables

| Table | Purpose | Automatic columns |
|---|---|---|
| `departments`, `shifts`, `production_lines`, `machines`, `bottle_types` | Master data | — |
| `employees` | Staff, department, role, shift, line, **daily_target** | — |
| `profiles` | Login → role (+ link to employee) | created by `handle_new_user` |
| `attendance` | Daily status, check-in/out | `worked_hours`, `overtime_hours` |
| `work_logs` | Assigned vs completed work per day | `completion_pct` |
| `production_records` | Run per line × shift × model | `accepted_qty`, `efficiency_pct`, `rejection_pct` |
| `machine_downtime` | Stoppages | `duration_minutes` |
| `orders` | Customer orders | `dispatched_qty`, `status` (trigger) |
| `trucks` | Vehicle registry | — |
| `truck_transactions` | One visit: arrival → exit | `status` (trigger), `waiting_minutes`, `service_minutes`, `turnaround_minutes` |
| `notifications`, `notification_reads` | Role-targeted alerts + per-user read state | written by triggers |
| `audit_log` | Old/new JSON, user, time | written by trigger |
| `factory_settings` | Alert thresholds, SLA, planned minutes | — |

## Integrity rules (CHECK constraints)
- `rejected_qty ≤ actual_qty`, `target_qty > 0`, quantities ≥ 0
- Truck timeline must be in order; bottle cargo requires a bottle type
- Production `end_time ≥ start_time`; one attendance row per employee per day

## Views (respect RLS via `security_invoker`)
`v_daily_production`, `v_daily_trucks`, `v_daily_attendance`, `v_daily_downtime`, `v_daily_effectiveness`.

## Demo data
Every sample row has `is_demo = true`. Remove with `select public.purge_demo_data();` (admin only).
