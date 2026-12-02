-- GlassFlow one-shot setup for a NEW Supabase project: all migrations + master data (no demo data).
-- Generated from supabase/migrations/*.sql + seed.sql. Paste into the SQL editor and run once.

-- ===== 20261202000001_core_schema.sql =====
-- ═══════════════════════════════════════════════════════════════════════
-- GlassFlow · Migration 001 · Core schema
-- Master data, operational tables and computed columns.
-- All derived numbers (accepted qty, efficiency, waiting time, worked hours,
-- overtime, downtime minutes) are GENERATED columns, so they recalculate
-- automatically whenever an authorised user inserts or updates a row.
-- ═══════════════════════════════════════════════════════════════════════

create extension if not exists "pgcrypto";

-- ── Enums ───────────────────────────────────────────────────────────────
create type public.app_role as enum ('admin', 'manager', 'supervisor', 'security', 'employee');
create type public.truck_operation as enum ('loading', 'unloading');
create type public.cargo_kind as enum ('bottles', 'raw_material', 'other');
create type public.truck_status as enum ('arrived', 'waiting', 'in_service', 'completed', 'exited');
create type public.attendance_status as enum ('present', 'late', 'half_day', 'absent', 'leave');
create type public.order_status as enum ('pending', 'in_production', 'partially_dispatched', 'completed', 'cancelled');
create type public.downtime_kind as enum ('planned', 'unplanned');
create type public.notification_severity as enum ('info', 'success', 'warning', 'critical');

-- ── Helper: updated_at ─────────────────────────────────────────────────
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ── Master data ────────────────────────────────────────────────────────
create table public.departments (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null unique,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.shifts (
  id             uuid primary key default gen_random_uuid(),
  name           text not null unique,          -- e.g. "A (Morning)"
  start_time     time not null,
  end_time       time not null,                 -- may be < start_time for night shifts
  standard_hours numeric(4,2) not null default 8 check (standard_hours > 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.production_lines (
  id                uuid primary key default gen_random_uuid(),
  code              text not null unique,       -- e.g. "L1"
  name              text not null,
  department_id     uuid references public.departments(id) on delete set null,
  rated_capacity_hr integer not null default 0 check (rated_capacity_hr >= 0),
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.machines (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,             -- e.g. "IS-01"
  name        text not null,                    -- e.g. "IS Machine 1"
  line_id     uuid references public.production_lines(id) on delete set null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.bottle_types (
  id           uuid primary key default gen_random_uuid(),
  sku          text not null unique,
  name         text not null,
  capacity_ml  integer not null check (capacity_ml > 0),
  glass_color  text not null default 'Flint',   -- Flint / Amber / Green / ...
  weight_g     numeric(8,2),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ── People ─────────────────────────────────────────────────────────────
create table public.employees (
  id               uuid primary key default gen_random_uuid(),
  employee_code    text not null unique,        -- e.g. "EMP-0012"
  full_name        text not null,
  phone            text,
  department_id    uuid references public.departments(id) on delete set null,
  job_role         text not null,
  shift_id         uuid references public.shifts(id) on delete set null,
  line_id          uuid references public.production_lines(id) on delete set null,
  -- Baseline daily output expected for this role (units, tasks, trucks…).
  -- Performance is measured against THIS, never against raw factory totals.
  daily_target     integer not null default 0 check (daily_target >= 0),
  hire_date        date,
  is_active        boolean not null default true,
  user_id          uuid unique references auth.users(id) on delete set null,
  is_demo          boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  full_name    text,
  role         public.app_role not null default 'employee',
  employee_id  uuid references public.employees(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.attendance (
  id              uuid primary key default gen_random_uuid(),
  employee_id     uuid not null references public.employees(id) on delete cascade,
  work_date       date not null,
  status          public.attendance_status not null default 'present',
  check_in        timestamptz,
  check_out       timestamptz,
  standard_hours  numeric(4,2) not null default 8,
  worked_hours    numeric(6,2) generated always as (
                    case when check_in is not null and check_out is not null and check_out > check_in
                         then round((extract(epoch from (check_out - check_in)) / 3600)::numeric, 2)
                         else 0 end) stored,
  overtime_hours  numeric(6,2) generated always as (
                    case when check_in is not null and check_out is not null and check_out > check_in
                         then greatest(round((extract(epoch from (check_out - check_in)) / 3600)::numeric, 2) - standard_hours, 0)
                         else 0 end) stored,
  notes           text,
  recorded_by     uuid references auth.users(id),
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (employee_id, work_date)
);

-- ── Production ─────────────────────────────────────────────────────────
create table public.production_records (
  id               uuid primary key default gen_random_uuid(),
  production_date  date not null,
  bottle_type_id   uuid not null references public.bottle_types(id),
  line_id          uuid not null references public.production_lines(id),
  shift_id         uuid not null references public.shifts(id),
  start_time       timestamptz,
  end_time         timestamptz,
  target_qty       integer not null check (target_qty > 0),
  actual_qty       integer not null default 0 check (actual_qty >= 0),
  rejected_qty     integer not null default 0 check (rejected_qty >= 0),
  -- Accepted Bottles = Total Production − Rejected Bottles
  accepted_qty     integer generated always as (actual_qty - rejected_qty) stored,
  -- Production Efficiency = (Actual Production / Target Production) × 100
  efficiency_pct   numeric(7,2) generated always as (round(actual_qty::numeric * 100 / target_qty, 2)) stored,
  rejection_pct    numeric(7,2) generated always as (
                     case when actual_qty > 0 then round(rejected_qty::numeric * 100 / actual_qty, 2) else 0 end) stored,
  is_closed        boolean not null default false,  -- shift run finished; triggers target alerts
  notes            text,
  recorded_by      uuid references auth.users(id),
  is_demo          boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint rejected_not_above_actual check (rejected_qty <= actual_qty),
  constraint end_after_start check (end_time is null or start_time is null or end_time >= start_time)
);
create index on public.production_records (production_date);
create index on public.production_records (line_id, production_date);

create table public.work_logs (
  id               uuid primary key default gen_random_uuid(),
  employee_id      uuid not null references public.employees(id) on delete cascade,
  work_date        date not null,
  production_record_id uuid references public.production_records(id) on delete set null,
  task             text not null,
  assigned_units   integer not null default 0 check (assigned_units >= 0),
  completed_units  integer not null default 0 check (completed_units >= 0),
  quality_issues   integer not null default 0 check (quality_issues >= 0),
  completion_pct   numeric(7,2) generated always as (
                     case when assigned_units > 0 then round(completed_units::numeric * 100 / assigned_units, 2) else 0 end) stored,
  is_demo          boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index on public.work_logs (employee_id, work_date);

create table public.machine_downtime (
  id                uuid primary key default gen_random_uuid(),
  machine_id        uuid not null references public.machines(id),
  started_at        timestamptz not null,
  ended_at          timestamptz,
  kind              public.downtime_kind not null default 'unplanned',
  reason            text not null,
  duration_minutes  numeric(8,1) generated always as (
                      case when ended_at is not null and ended_at > started_at
                           then round((extract(epoch from (ended_at - started_at)) / 60)::numeric, 1)
                           else null end) stored,
  recorded_by       uuid references auth.users(id),
  is_demo           boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index on public.machine_downtime (started_at);

-- ── Orders & logistics ─────────────────────────────────────────────────
create table public.orders (
  id              uuid primary key default gen_random_uuid(),
  order_no        text not null unique,
  customer_name   text not null,
  bottle_type_id  uuid not null references public.bottle_types(id),
  quantity        integer not null check (quantity > 0),
  dispatched_qty  integer not null default 0 check (dispatched_qty >= 0),
  due_date        date,
  status          public.order_status not null default 'pending',
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.trucks (
  id               uuid primary key default gen_random_uuid(),
  registration_no  text not null unique,
  transporter      text,
  capacity_units   integer,
  is_demo          boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.truck_transactions (
  id                   uuid primary key default gen_random_uuid(),
  truck_id             uuid not null references public.trucks(id),
  driver_name          text not null,
  driver_phone         text,
  operation            public.truck_operation not null,
  cargo                public.cargo_kind not null default 'bottles',
  bottle_type_id       uuid references public.bottle_types(id),
  material_description text,
  quantity             integer not null default 0 check (quantity >= 0),
  order_id             uuid references public.orders(id) on delete set null,
  arrived_at           timestamptz not null default now(),
  gate_in_at           timestamptz,          -- entered the yard (now waiting for a bay)
  service_start_at     timestamptz,          -- loading / unloading started
  service_end_at       timestamptz,          -- loading / unloading completed
  exited_at            timestamptz,          -- left the factory gate
  status               public.truck_status not null default 'arrived',  -- derived by trigger
  waiting_minutes      numeric(8,1) generated always as (
                         case when service_start_at is not null
                              then round((extract(epoch from (service_start_at - arrived_at)) / 60)::numeric, 1) end) stored,
  service_minutes      numeric(8,1) generated always as (
                         case when service_start_at is not null and service_end_at is not null
                              then round((extract(epoch from (service_end_at - service_start_at)) / 60)::numeric, 1) end) stored,
  turnaround_minutes   numeric(8,1) generated always as (
                         case when exited_at is not null
                              then round((extract(epoch from (exited_at - arrived_at)) / 60)::numeric, 1) end) stored,
  notes                text,
  recorded_by          uuid references auth.users(id),
  is_demo              boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint bottles_need_type check (cargo <> 'bottles' or bottle_type_id is not null),
  constraint timeline_order check (
    (gate_in_at       is null or gate_in_at       >= arrived_at) and
    (service_start_at is null or service_start_at >= arrived_at) and
    (service_end_at   is null or (service_start_at is not null and service_end_at >= service_start_at)) and
    (exited_at        is null or exited_at        >= arrived_at)
  )
);
create index on public.truck_transactions (arrived_at);
create index on public.truck_transactions (status);

-- ── System ─────────────────────────────────────────────────────────────
create table public.factory_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

insert into public.factory_settings (key, value) values
  ('truck_wait_alert_minutes', '45'),
  ('rejection_alert_percent',  '5'),
  ('truck_turnaround_sla_minutes', '90'),
  ('planned_minutes_per_line_per_day', '1440');

create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null,      -- truck_arrival, truck_waiting, loading_completed, target_achieved, below_target, high_rejection, attendance, downtime
  severity      public.notification_severity not null default 'info',
  title         text not null,
  message       text not null,
  entity_table  text,
  entity_id     uuid,
  target_roles  public.app_role[] not null default array['admin','manager']::public.app_role[],
  created_at    timestamptz not null default now()
);
create index on public.notifications (created_at desc);

create table public.notification_reads (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (notification_id, user_id)
);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  record_id   uuid,
  action      text not null check (action in ('INSERT','UPDATE','DELETE')),
  old_data    jsonb,
  new_data    jsonb,
  changed_by  uuid,
  changed_at  timestamptz not null default now()
);
create index on public.audit_log (table_name, record_id);
create index on public.audit_log (changed_at desc);

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['departments','shifts','production_lines','machines','bottle_types','employees','profiles',
                           'attendance','production_records','work_logs','machine_downtime','orders','trucks','truck_transactions']
  loop
    execute format('create trigger trg_%1$s_touch before update on public.%1$I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ===== 20261202000002_automation.sql =====
-- ═══════════════════════════════════════════════════════════════════════
-- GlassFlow · Migration 002 · Automation
-- Truck status derivation, order dispatch roll-up, smart notifications,
-- audit history and new-user profile creation.
-- ═══════════════════════════════════════════════════════════════════════

-- ── Settings helper ────────────────────────────────────────────────────
create or replace function public.setting_num(p_key text, p_default numeric)
returns numeric language sql stable as $$
  select coalesce((select (value #>> '{}')::numeric from public.factory_settings where key = p_key), p_default);
$$;

-- ── Notification helper (SECURITY DEFINER so triggers can always write) ─
create or replace function public.notify(
  p_kind text, p_severity public.notification_severity, p_title text, p_message text,
  p_table text, p_id uuid,
  p_roles public.app_role[] default array['admin','manager']::public.app_role[]
) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (kind, severity, title, message, entity_table, entity_id, target_roles)
  values (p_kind, p_severity, p_title, p_message, p_table, p_id, p_roles);
end $$;
revoke execute on function public.notify from public, anon, authenticated;

-- ── Trucks: derive status from the timeline ────────────────────────────
-- Arrived → Waiting → Loading/Unloading → Completed → Exited
create or replace function public.derive_truck_status() returns trigger
language plpgsql as $$
begin
  new.status := case
    when new.exited_at        is not null then 'exited'
    when new.service_end_at   is not null then 'completed'
    when new.service_start_at is not null then 'in_service'
    when new.gate_in_at       is not null then 'waiting'
    else 'arrived'
  end;
  return new;
end $$;

create trigger trg_truck_status
before insert or update on public.truck_transactions
for each row execute function public.derive_truck_status();

-- ── Trucks: notifications + order dispatch ─────────────────────────────
create or replace function public.after_truck_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_reg text;
begin
  select registration_no into v_reg from public.trucks where id = new.truck_id;

  if tg_op = 'INSERT' then
    perform public.notify('truck_arrival', 'info', 'New truck arrival',
      format('%s arrived for %s (%s).', v_reg, new.operation, coalesce(new.driver_name, 'driver')),
      'truck_transactions', new.id, array['admin','manager','security','supervisor']::public.app_role[]);
  end if;

  if new.service_end_at is not null and (tg_op = 'INSERT' or old.service_end_at is null) then
    perform public.notify('loading_completed', 'success',
      initcap(new.operation::text) || ' completed',
      format('%s finished %s of %s units.', v_reg, new.operation, new.quantity),
      'truck_transactions', new.id, array['admin','manager','security']::public.app_role[]);

    -- Roll dispatched bottles up to the customer order
    if new.operation = 'loading' and new.order_id is not null then
      update public.orders o
         set dispatched_qty = o.dispatched_qty + new.quantity,
             status = case when o.dispatched_qty + new.quantity >= o.quantity then 'completed'::public.order_status
                           else 'partially_dispatched'::public.order_status end
       where o.id = new.order_id;
    end if;
  end if;

  return new;
end $$;

create trigger trg_truck_after
after insert or update on public.truck_transactions
for each row execute function public.after_truck_change();

-- Waiting-too-long sweep. Schedule every 5 min with pg_cron (see README):
--   select cron.schedule('truck-wait-alerts', '*/5 * * * *', 'select public.check_truck_wait_alerts()');
create or replace function public.check_truck_wait_alerts() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_limit numeric := public.setting_num('truck_wait_alert_minutes', 45);
  r record;
  n integer := 0;
begin
  for r in
    select t.id, tr.registration_no, round(extract(epoch from (now() - t.arrived_at)) / 60) as mins
      from public.truck_transactions t
      join public.trucks tr on tr.id = t.truck_id
     where t.status in ('arrived','waiting')
       and now() - t.arrived_at > make_interval(mins => v_limit::int)
       and not exists (select 1 from public.notifications n
                        where n.kind = 'truck_waiting' and n.entity_id = t.id)
  loop
    perform public.notify('truck_waiting', 'warning', 'Truck waiting too long',
      format('%s has been waiting %s min (limit %s).', r.registration_no, r.mins, v_limit),
      'truck_transactions', r.id, array['admin','manager','security','supervisor']::public.app_role[]);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ── Production: target / rejection alerts ──────────────────────────────
create or replace function public.after_production_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_line text;
  v_rej_limit numeric := public.setting_num('rejection_alert_percent', 5);
begin
  select code into v_line from public.production_lines where id = new.line_id;

  if new.rejection_pct > v_rej_limit
     and (tg_op = 'INSERT' or old.rejection_pct <= v_rej_limit) then
    perform public.notify('high_rejection', 'critical', 'High rejection rate',
      format('Line %s: %s%% rejected (limit %s%%).', v_line, new.rejection_pct, v_rej_limit),
      'production_records', new.id, array['admin','manager','supervisor']::public.app_role[]);
  end if;

  if new.is_closed and (tg_op = 'INSERT' or not old.is_closed) then
    if new.actual_qty >= new.target_qty then
      perform public.notify('target_achieved', 'success', 'Production target achieved',
        format('Line %s hit %s%% of target (%s / %s).', v_line, new.efficiency_pct, new.actual_qty, new.target_qty),
        'production_records', new.id, array['admin','manager','supervisor']::public.app_role[]);
    else
      perform public.notify('below_target', 'warning', 'Production below target',
        format('Line %s closed at %s%% of target (%s / %s).', v_line, new.efficiency_pct, new.actual_qty, new.target_qty),
        'production_records', new.id, array['admin','manager','supervisor']::public.app_role[]);
    end if;
  end if;
  return new;
end $$;

create trigger trg_production_after
after insert or update on public.production_records
for each row execute function public.after_production_change();

-- ── Downtime alerts ────────────────────────────────────────────────────
create or replace function public.after_downtime_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_machine text;
begin
  select name into v_machine from public.machines where id = new.machine_id;
  perform public.notify('downtime',
    case when new.kind = 'unplanned' then 'critical' else 'info' end::public.notification_severity,
    'Machine downtime',
    format('%s stopped (%s): %s', v_machine, new.kind, new.reason),
    'machine_downtime', new.id, array['admin','manager','supervisor']::public.app_role[]);
  return new;
end $$;

create trigger trg_downtime_after
after insert on public.machine_downtime
for each row execute function public.after_downtime_insert();

-- ── Attendance alerts ──────────────────────────────────────────────────
create or replace function public.after_attendance_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if new.status in ('absent','late') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    select full_name into v_name from public.employees where id = new.employee_id;
    perform public.notify('attendance', 'warning', 'Attendance issue',
      format('%s marked %s on %s.', v_name, new.status, to_char(new.work_date, 'DD Mon')),
      'attendance', new.id, array['admin','manager','supervisor']::public.app_role[]);
  end if;
  return new;
end $$;

create trigger trg_attendance_after
after insert or update on public.attendance
for each row execute function public.after_attendance_change();

-- ── Audit history ──────────────────────────────────────────────────────
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (table_name, record_id, action, old_data, new_data, changed_by)
  values (
    tg_table_name,
    coalesce((case when tg_op = 'DELETE' then old.id else new.id end)::uuid, null),
    tg_op,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end,
    auth.uid()
  );
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['employees','profiles','attendance','production_records','work_logs','machine_downtime',
                           'orders','trucks','truck_transactions','bottle_types','factory_settings']
  loop
    if t = 'factory_settings' then continue; end if;  -- no uuid id column
    execute format('create trigger trg_%1$s_audit after insert or update or delete on public.%1$I
                    for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- ── New auth user → profile (role defaults to least privilege) ─────────
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email), 'employee');
  return new;
end $$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ── Realtime: website and mobile app receive the same live updates ─────
alter publication supabase_realtime add table
  public.truck_transactions, public.production_records, public.attendance,
  public.machine_downtime, public.orders, public.notifications, public.work_logs, public.employees;

-- ===== 20261202000003_security_rls.sql =====
-- ═══════════════════════════════════════════════════════════════════════
-- GlassFlow · Migration 003 · Role-based access (Row Level Security)
--
--   admin      full access
--   manager    production, trucks, employees, orders, reports
--   supervisor shift & department ops: production, attendance, work logs, downtime
--   security   truck entry / exit registration
--   employee   own attendance and assigned work only
--
-- The browser only ever holds the anon key; these policies are the
-- real security boundary, not the UI.
-- ═══════════════════════════════════════════════════════════════════════

create or replace function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.has_role(variadic roles public.app_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.current_app_role() = any(roles), false);
$$;

create or replace function public.current_employee_id() returns uuid
language sql stable security definer set search_path = public as $$
  select employee_id from public.profiles where id = auth.uid();
$$;

-- Enable RLS everywhere
do $$
declare t text;
begin
  foreach t in array array['departments','shifts','production_lines','machines','bottle_types','employees','profiles',
                           'attendance','production_records','work_logs','machine_downtime','orders','trucks',
                           'truck_transactions','factory_settings','notifications','notification_reads','audit_log']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ── Reference data: every signed-in user can read; admin (and manager for catalogue) writes
do $$
declare t text;
begin
  foreach t in array array['departments','shifts','production_lines','machines','bottle_types','factory_settings']
  loop
    execute format('create policy "%1$s_read" on public.%1$I for select to authenticated using (true)', t);
    execute format('create policy "%1$s_admin_write" on public.%1$I for all to authenticated
                    using (public.has_role(''admin'')) with check (public.has_role(''admin''))', t);
  end loop;
end $$;
create policy "bottle_types_manager_write" on public.bottle_types for all to authenticated
  using (public.has_role('manager')) with check (public.has_role('manager'));

-- ── Profiles: read own; admin manages everyone (prevents self role-escalation)
create policy "profiles_read_own"   on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role('admin','manager'));
create policy "profiles_admin_write" on public.profiles for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

-- ── Employees
create policy "employees_read" on public.employees for select to authenticated
  using (public.has_role('admin','manager','supervisor') or id = public.current_employee_id());
create policy "employees_write" on public.employees for all to authenticated
  using (public.has_role('admin','manager')) with check (public.has_role('admin','manager'));

-- ── Attendance & work logs: supervisors run the shift; employees see their own
create policy "attendance_read" on public.attendance for select to authenticated
  using (public.has_role('admin','manager','supervisor') or employee_id = public.current_employee_id());
create policy "attendance_write" on public.attendance for all to authenticated
  using (public.has_role('admin','manager','supervisor')) with check (public.has_role('admin','manager','supervisor'));

create policy "work_logs_read" on public.work_logs for select to authenticated
  using (public.has_role('admin','manager','supervisor') or employee_id = public.current_employee_id());
create policy "work_logs_write" on public.work_logs for all to authenticated
  using (public.has_role('admin','manager','supervisor')) with check (public.has_role('admin','manager','supervisor'));

-- ── Production & downtime
create policy "production_read" on public.production_records for select to authenticated
  using (public.has_role('admin','manager','supervisor'));
create policy "production_write" on public.production_records for all to authenticated
  using (public.has_role('admin','manager','supervisor')) with check (public.has_role('admin','manager','supervisor'));

create policy "downtime_read" on public.machine_downtime for select to authenticated
  using (public.has_role('admin','manager','supervisor'));
create policy "downtime_write" on public.machine_downtime for all to authenticated
  using (public.has_role('admin','manager','supervisor')) with check (public.has_role('admin','manager','supervisor'));

-- ── Orders
create policy "orders_read" on public.orders for select to authenticated
  using (public.has_role('admin','manager','supervisor','security'));
create policy "orders_write" on public.orders for all to authenticated
  using (public.has_role('admin','manager')) with check (public.has_role('admin','manager'));

-- ── Trucks: security registers entry/exit; supervisors can see the yard
create policy "trucks_read" on public.trucks for select to authenticated
  using (public.has_role('admin','manager','supervisor','security'));
create policy "trucks_write" on public.trucks for all to authenticated
  using (public.has_role('admin','manager','security')) with check (public.has_role('admin','manager','security'));

create policy "truck_tx_read" on public.truck_transactions for select to authenticated
  using (public.has_role('admin','manager','supervisor','security'));
create policy "truck_tx_insert" on public.truck_transactions for insert to authenticated
  with check (public.has_role('admin','manager','security'));
create policy "truck_tx_update" on public.truck_transactions for update to authenticated
  using (public.has_role('admin','manager','security','supervisor'))
  with check (public.has_role('admin','manager','security','supervisor'));
create policy "truck_tx_delete" on public.truck_transactions for delete to authenticated
  using (public.has_role('admin','manager'));

-- ── Notifications: delivered by role
create policy "notifications_read" on public.notifications for select to authenticated
  using (public.current_app_role() = any(target_roles));
create policy "notification_reads_own" on public.notification_reads for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── Audit log: read-only for admin & manager (written only by trigger)
create policy "audit_read" on public.audit_log for select to authenticated
  using (public.has_role('admin','manager'));

-- ── Demo data purge (admin only) ───────────────────────────────────────
create or replace function public.purge_demo_data() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('admin') then
    raise exception 'Only admins can purge demo data';
  end if;
  delete from public.truck_transactions where is_demo;
  delete from public.trucks              where is_demo;
  delete from public.work_logs           where is_demo;
  delete from public.attendance          where is_demo;
  delete from public.machine_downtime    where is_demo;
  delete from public.production_records  where is_demo;
  delete from public.orders              where is_demo;
  delete from public.employees           where is_demo;
  delete from public.notifications;
end $$;
grant execute on function public.purge_demo_data to authenticated;

-- ===== 20261202000004_analytics_views.sql =====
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

-- ===== 20261202000005_access_and_users.sql =====
-- ═══════════════════════════════════════════════════════════════════════
-- GlassFlow · Migration 005 · API grants + in-app user management
--
-- • Newer Supabase projects no longer grant API access to new tables
--   automatically, so signed-in users get explicit table privileges here.
--   Row Level Security (migration 003) still decides which ROWS each role sees.
-- • profiles gains email + is_active so admins can manage people inside the
--   app (Users page). A deactivated profile has no role → no data access.
-- ═══════════════════════════════════════════════════════════════════════

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
-- anon (not signed in) gets no table access at all.

-- ── Profiles: email + active flag ─────────────────────────────────────
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists is_active boolean not null default true;
update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email), new.email, 'employee')
  on conflict (id) do nothing;
  return new;
end $$;

-- Inactive users have no role, so every RLS policy denies them.
create or replace function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and is_active;
$$;

create or replace function public.current_employee_id() returns uuid
language sql stable security definer set search_path = public as $$
  select employee_id from public.profiles where id = auth.uid() and is_active;
$$;

-- Users may read their own profile even when inactive (so the app can explain why).
drop policy if exists "profiles_read_own" on public.profiles;
create policy "profiles_read_own" on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_role('admin','manager'));

-- An admin can't lock themselves out by demoting/deactivating their own account.
create or replace function public.protect_own_admin() returns trigger
language plpgsql as $$
begin
  if new.id = auth.uid() and old.role = 'admin' and (new.role <> 'admin' or not new.is_active) then
    raise exception 'You cannot remove your own admin access. Ask another admin.';
  end if;
  return new;
end $$;

drop trigger if exists trg_profiles_protect_admin on public.profiles;
create trigger trg_profiles_protect_admin before update on public.profiles
for each row execute function public.protect_own_admin();

alter publication supabase_realtime add table public.profiles;

-- ===== seed.sql =====
-- ═══════════════════════════════════════════════════════════════════════
-- GlassFlow · seed.sql
--
-- PART A  Master data (departments, shifts, lines, machines, bottle types).
--         Edit these to match your factory – they are configuration, not demo.
--
-- Sample / demo operational data lives separately in seed-demo.sql.
-- Do NOT run that file on a production database.
-- ═══════════════════════════════════════════════════════════════════════

-- ── PART A · Master data ───────────────────────────────────────────────
insert into public.departments (code, name) values
  ('BATCH', 'Batch House'),
  ('FURN',  'Furnace'),
  ('FORM',  'Forming (IS Machines)'),
  ('QC',    'Quality Control'),
  ('PACK',  'Packing & Warehouse'),
  ('LOG',   'Logistics & Dispatch'),
  ('MAINT', 'Maintenance')
on conflict (code) do nothing;

insert into public.shifts (name, start_time, end_time, standard_hours) values
  ('A · Morning',   '06:00', '14:00', 8),
  ('B · Afternoon', '14:00', '22:00', 8),
  ('C · Night',     '22:00', '06:00', 8)
on conflict (name) do nothing;

insert into public.production_lines (code, name, department_id, rated_capacity_hr)
select v.code, v.name, d.id, v.cap
  from (values ('L1','Line 1 · Beverage', 1500), ('L2','Line 2 · Pharma', 1100),
               ('L3','Line 3 · Spirits', 900),   ('L4','Line 4 · Food Jars', 1200)) v(code,name,cap)
  cross join (select id from public.departments where code = 'FORM') d
on conflict (code) do nothing;

insert into public.machines (code, name, line_id)
select l.code || '-IS', 'IS Machine ' || substr(l.code, 2), l.id from public.production_lines l
union all
select l.code || '-LEHR', 'Annealing Lehr ' || substr(l.code, 2), l.id from public.production_lines l
on conflict (code) do nothing;

insert into public.bottle_types (sku, name, capacity_ml, glass_color, weight_g) values
  ('BT-200-FL', 'Soda 200 ml',        200,  'Flint', 210),
  ('BT-330-AM', 'Beer Longneck 330 ml',330, 'Amber', 190),
  ('BT-500-FL', 'Juice 500 ml',       500,  'Flint', 320),
  ('BT-750-GR', 'Wine Bordeaux 750 ml',750, 'Green', 450),
  ('BT-100-AM', 'Pharma Syrup 100 ml',100,  'Amber', 120),
  ('JR-400-FL', 'Food Jar 400 ml',    400,  'Flint', 260)
on conflict (sku) do nothing;


-- ===== scheduled waiting-truck alerts =====
create extension if not exists pg_cron;
select cron.schedule('truck-wait-alerts', '*/5 * * * *', 'select public.check_truck_wait_alerts()');
