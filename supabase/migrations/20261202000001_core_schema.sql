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
