-- ═══════════════════════════════════════════════════════════════════════
-- GlassFlow · Migration 004 · Analytics views
-- security_invoker = true → views respect the caller's RLS policies.
-- The TypeScript in src/lib/calculations.ts implements the same formulas
-- (covered by unit tests) so demo mode and live mode agree.
-- ═══════════════════════════════════════════════════════════════════════

create or replace view public.v_daily_production with (security_invoker = true) as
select production_date                               as day,
       sum(target_qty)                               as target_qty,
       sum(actual_qty)                               as actual_qty,
       sum(rejected_qty)                             as rejected_qty,
       sum(accepted_qty)                             as accepted_qty,
       round(sum(actual_qty)::numeric * 100 / nullif(sum(target_qty), 0), 2)   as efficiency_pct,
       round(sum(rejected_qty)::numeric * 100 / nullif(sum(actual_qty), 0), 2) as rejection_pct
  from public.production_records
 group by production_date;

create or replace view public.v_daily_trucks with (security_invoker = true) as
select (arrived_at at time zone 'Asia/Kolkata')::date                          as day,
       count(*)                                                                as arrivals,
       count(*) filter (where status not in ('exited'))                        as inside,
       count(*) filter (where status in ('completed','exited'))                as completed,
       coalesce(sum(quantity) filter (where operation = 'loading'   and cargo = 'bottles' and status in ('completed','exited')), 0) as bottles_loaded,
       coalesce(sum(quantity) filter (where operation = 'unloading' and cargo = 'bottles' and status in ('completed','exited')), 0) as bottles_unloaded,
       round(avg(waiting_minutes), 1)                                          as avg_wait_min,
       round(avg(turnaround_minutes), 1)                                       as avg_turnaround_min
  from public.truck_transactions
 group by 1;

create or replace view public.v_daily_attendance with (security_invoker = true) as
select work_date                                              as day,
       count(*) filter (where status in ('present','late','half_day')) as present,
       count(*) filter (where status = 'late')                as late,
       count(*) filter (where status = 'absent')              as absent,
       count(*) filter (where status = 'leave')               as on_leave,
       round(sum(worked_hours), 1)                            as worked_hours,
       round(sum(overtime_hours), 1)                          as overtime_hours
  from public.attendance
 group by work_date;

create or replace view public.v_daily_downtime with (security_invoker = true) as
select (started_at at time zone 'Asia/Kolkata')::date as day,
       count(*)                                        as events,
       round(sum(coalesce(duration_minutes, extract(epoch from (now() - started_at)) / 60)), 1) as minutes,
       count(*) filter (where kind = 'unplanned')      as unplanned_events
  from public.machine_downtime
 group by 1;

-- Overall Equipment Effectiveness style score:
--   availability = (planned − downtime) / planned
--   performance  = actual / target
--   quality      = accepted / actual
create or replace view public.v_daily_effectiveness with (security_invoker = true) as
with lines as (select count(*) as n from public.production_lines where is_active)
select p.day,
       round(greatest(0, 1 - coalesce(d.minutes, 0) / nullif((select n from lines) * public.setting_num('planned_minutes_per_line_per_day', 1440), 0)) * 100, 2) as availability_pct,
       least(p.efficiency_pct, 100)                                                          as performance_pct,
       round(p.accepted_qty::numeric * 100 / nullif(p.actual_qty, 0), 2)                      as quality_pct,
       round(
         greatest(0, 1 - coalesce(d.minutes, 0) / nullif((select n from lines) * public.setting_num('planned_minutes_per_line_per_day', 1440), 0))
         * least(p.efficiency_pct, 100) / 100
         * (p.accepted_qty::numeric / nullif(p.actual_qty, 0)) * 100, 2)                     as effectiveness_pct
  from public.v_daily_production p
  left join public.v_daily_downtime d on d.day = p.day;
