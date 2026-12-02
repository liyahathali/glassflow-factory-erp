-- Automatic calculations
do $$
declare r record; tx record; o record;
begin
  -- production generated columns
  insert into public.production_records (production_date, bottle_type_id, line_id, shift_id, target_qty, actual_qty, rejected_qty, is_closed)
  select current_date, (select id from public.bottle_types limit 1), (select id from public.production_lines limit 1),
         (select id from public.shifts limit 1), 10000, 9000, 900, true
  returning * into r;
  assert r.accepted_qty = 8100, 'accepted qty';
  assert r.efficiency_pct = 90.00, 'efficiency';
  assert r.rejection_pct = 10.00, 'rejection pct';
  assert exists(select 1 from public.notifications where entity_id = r.id and kind = 'high_rejection'), 'high rejection alert';
  assert exists(select 1 from public.notifications where entity_id = r.id and kind = 'below_target'), 'below target alert';

  -- truck lifecycle + order roll-up
  insert into public.orders (order_no, customer_name, bottle_type_id, quantity) values ('T-1','Test', (select id from public.bottle_types limit 1), 5000) returning * into o;
  insert into public.trucks (registration_no) values ('TEST-01');
  insert into public.truck_transactions (truck_id, driver_name, operation, cargo, bottle_type_id, quantity, order_id, arrived_at)
  values ((select id from public.trucks where registration_no='TEST-01'), 'D', 'loading', 'bottles',
          (select id from public.bottle_types limit 1), 5000, o.id, now() - interval '90 min') returning * into tx;
  assert tx.status = 'arrived', 'status arrived';
  update public.truck_transactions set gate_in_at = now() - interval '85 min' where id = tx.id returning * into tx;
  assert tx.status = 'waiting', 'status waiting';
  assert public.check_truck_wait_alerts() >= 1, 'wait alert';
  update public.truck_transactions set service_start_at = now() - interval '60 min' where id = tx.id returning * into tx;
  assert tx.status = 'in_service' and tx.waiting_minutes = 30.0, 'in service + waiting minutes';
  update public.truck_transactions set service_end_at = now() - interval '20 min' where id = tx.id returning * into tx;
  assert tx.status = 'completed' and tx.service_minutes = 40.0, 'completed';
  select * into o from public.orders where id = o.id;
  assert o.dispatched_qty = 5000 and o.status = 'completed', 'order dispatch roll-up';
  update public.truck_transactions set exited_at = now() where id = tx.id returning * into tx;
  assert tx.status = 'exited' and tx.turnaround_minutes = 90.0, 'exited';

  -- attendance overtime
  insert into public.attendance (employee_id, work_date, status, check_in, check_out)
  values ((select id from public.employees limit 1), current_date, 'late', now() - interval '10 hours', now()) returning * into r;
  assert r.worked_hours = 10.00 and r.overtime_hours = 2.00, 'overtime';

  assert (select count(*) from public.audit_log) > 0, 'audit history';
  assert (select count(*) from public.v_daily_effectiveness) >= 35, 'effectiveness view';
  assert (select count(distinct truck_id) from public.truck_transactions where is_demo) > 10, 'seed randomness';
end $$;

-- RLS: security guard can register trucks but cannot read production
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'guard@test');
update public.profiles set role = 'security' where id = '00000000-0000-0000-0000-00000000000a';
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  assert (select count(*) from public.production_records) = 0, 'security must not see production';
  assert (select count(*) from public.truck_transactions) > 0, 'security sees trucks';
  begin
    update public.profiles set role = 'admin' where id = auth.uid();
    assert (select role from public.profiles where id = auth.uid()) is null or
           (select role from public.profiles where id = auth.uid()) = 'security', 'no self escalation';
  end;
end $$;
do $$ begin
  assert (select current_setting('request.jwt.claim.sub')) is not null;
end $$;
reset role;
-- deactivated users lose all access
update public.profiles set is_active = false where id = '00000000-0000-0000-0000-00000000000a';
set role authenticated;
do $$ begin
  assert (select count(*) from public.truck_transactions) = 0, 'inactive user must see nothing';
  assert (select count(*) from public.profiles) = 1, 'inactive user still sees own profile';
end $$;
reset role;
-- admin cannot demote self
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000b', 'boss@test');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000b';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  begin
    update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-00000000000b';
    raise exception 'should have failed';
  exception when raise_exception then
    if sqlerrm = 'should have failed' then raise; end if;
  end;
  assert (select email from public.profiles where id = '00000000-0000-0000-0000-00000000000b') = 'boss@test', 'email captured';
end $$;

