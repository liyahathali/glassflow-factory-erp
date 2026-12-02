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
