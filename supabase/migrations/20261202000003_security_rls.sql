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
