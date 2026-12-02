-- ═══════════════════════════════════════════════════════════════════════
-- GlassFlow · seed.sql
--
-- PART A  Master data (departments, shifts, lines, machines, bottle types).
--         Edit these to match your factory – they are configuration, not demo.
--
-- PART B  ⚠ SAMPLE / DEMO DATA ⚠
--         Every operational row below is flagged is_demo = true and the UI
--         shows a "Demo data" badge while any exists. Remove it all with:
--             select public.purge_demo_data();   -- as an admin user
--         or simply skip PART B when seeding production.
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

-- ── PART B · SAMPLE / DEMO DATA (is_demo = true) ───────────────────────
select setseed(0.42);

-- 48 sample employees spread across departments, shifts and lines
insert into public.employees (employee_code, full_name, department_id, job_role, shift_id, line_id, daily_target, hire_date, is_demo)
select format('DEMO-%s', lpad(g::text, 3, '0')),
       (array['Arun','Priya','Karthik','Divya','Suresh','Lakshmi','Vijay','Meena','Ravi','Anitha','Ganesh','Kavya',
              'Murugan','Deepa','Senthil','Revathi'])[1 + (g % 16)] || ' ' ||
       (array['Kumar','Raj','Selvam','Devi','Babu','Rani','Pandian','Mohan'])[1 + (g % 8)],
       d.id,
       case d.code when 'FORM' then 'IS Operator' when 'QC' then 'QC Inspector' when 'PACK' then 'Packer'
                   when 'LOG' then 'Loader' when 'FURN' then 'Furnace Operator' when 'BATCH' then 'Batch Mixer'
                   else 'Technician' end,
       (select id from public.shifts order by start_time offset (g % 3) limit 1),
       case when d.code in ('FORM','QC','PACK') then (select id from public.production_lines order by code offset (g % 4) limit 1) end,
       case d.code when 'FORM' then 2500 when 'QC' then 3000 when 'PACK' then 2800 when 'LOG' then 6 else 8 end,
       current_date - (200 + g * 17),
       true
  from generate_series(1, 48) g
  join lateral (select * from public.departments order by code offset (g % 7) limit 1) d on true;

-- 35 days of production per line & shift
insert into public.production_records (production_date, bottle_type_id, line_id, shift_id, start_time, end_time,
                                       target_qty, actual_qty, rejected_qty, is_closed, is_demo)
select day, bt.id, l.id, s.id,
       day + s.start_time, day + s.start_time + interval '8 hours',
       l.rated_capacity_hr * 8 as target,
       round(l.rated_capacity_hr * 8 * (0.82 + random() * 0.24))::int,
       0, true, true
  from generate_series(current_date - 35, current_date - 1, interval '1 day') day
  cross join public.production_lines l
  cross join public.shifts s
  cross join lateral (select id from public.bottle_types where day is not null and l.id is not null and s.id is not null order by random() limit 1) bt;

update public.production_records
   set rejected_qty = round(actual_qty * (0.015 + random() * 0.05))::int
 where is_demo;

-- Downtime events (a few per week)
insert into public.machine_downtime (machine_id, started_at, ended_at, kind, reason, is_demo)
select m.id, ts, ts + make_interval(mins => (15 + floor(random() * 120))::int),
       case when random() < 0.7 then 'unplanned' else 'planned' end::public.downtime_kind,
       (array['Mould change','Gob feeder jam','Lehr belt fault','Power dip','Preventive maintenance','Swab / lubrication'])[1 + floor(random() * 6)::int],
       true
  from generate_series(current_date - 35, current_date - 1, interval '1 day') d
  cross join lateral (select id from public.machines where d is not null order by random() limit 1) m
  cross join lateral (select d + make_interval(hours => (floor(random() * 22))::int) as ts) t
 where random() < 0.6;

-- Attendance for the last 35 days
insert into public.attendance (employee_id, work_date, status, check_in, check_out, is_demo)
select e.id, day::date, st,
       case when st in ('present','late','half_day') then day + s.start_time + make_interval(mins => case when st = 'late' then 25 + floor(random()*30)::int else floor(random()*8)::int end) end,
       case when st in ('present','late','half_day') then day + s.start_time + make_interval(hours => case when st = 'half_day' then 4 else 8 end, mins => floor(random() * 90)::int) end,
       true
  from public.employees e
  join public.shifts s on s.id = e.shift_id
  cross join generate_series(current_date - 35, current_date - 1, interval '1 day') day
  cross join lateral (select case when r < 0.06 then 'absent' when r < 0.09 then 'leave' when r < 0.16 then 'late'
                                  when r < 0.18 then 'half_day' else 'present' end::public.attendance_status as st
                        from (select random() as r where e.id is not null and day is not null) x) a
 where e.is_demo;

-- Work logs vs each person's assigned daily target
insert into public.work_logs (employee_id, work_date, task, assigned_units, completed_units, quality_issues, is_demo)
select a.employee_id, a.work_date, e.job_role || ' duties', e.daily_target,
       round(e.daily_target * (case when a.status = 'half_day' then 0.5 else 1 end) * (0.78 + random() * 0.3))::int,
       floor(random() * 4)::int, true
  from public.attendance a join public.employees e on e.id = a.employee_id
 where a.is_demo and a.status in ('present','late','half_day');

-- Customer orders
insert into public.orders (order_no, customer_name, bottle_type_id, quantity, due_date, status, is_demo)
select format('DEMO-SO-%s', 2400 + g),
       (array['Sample Beverages Ltd','Demo Pharma Co','Example Spirits','Test Foods Pvt Ltd'])[1 + (g % 4)],
       (select id from public.bottle_types order by sku offset (g % 6) limit 1),
       (20 + floor(random() * 60))::int * 1000, current_date + (g % 20), 'pending', true
  from generate_series(1, 14) g;

-- Trucks and 35 days of movements (+ none for today: today starts empty)
insert into public.trucks (registration_no, transporter, capacity_units, is_demo)
select format('TN-%s-DM-%s', 10 + (g % 60), lpad((1000 + g * 37)::text, 4, '0')),
       (array['Demo Logistics','Sample Carriers','Example Freight'])[1 + (g % 3)], 24000, true
  from generate_series(1, 30) g;

insert into public.truck_transactions (truck_id, driver_name, driver_phone, operation, cargo, bottle_type_id,
                                       material_description, quantity, arrived_at, gate_in_at, service_start_at,
                                       service_end_at, exited_at, is_demo)
select t.id, 'Demo Driver ' || g, '+91-90000-' || lpad(g::text, 5, '0'),
       op, cargo,
       case when cargo = 'bottles' then (select id from public.bottle_types where g > 0 order by random() limit 1) end,
       case when cargo = 'raw_material' then (array['Silica sand','Soda ash','Limestone','Cullet'])[1 + floor(random()*4)::int] end,
       (8 + floor(random() * 16))::int * 1000,
       arr, arr + interval '5 min', arr + make_interval(mins => w), arr + make_interval(mins => w + sv),
       arr + make_interval(mins => w + sv + 10), true
  from generate_series(1, 35 * 9) g
  cross join lateral (select id from public.trucks where is_demo and g > 0 order by random() limit 1) t
  cross join lateral (select (current_date - (1 + (g % 35))) + make_interval(hours => 6 + floor(random() * 14)::int, mins => floor(random()*60)::int) as arr,
                             case when random() < 0.7 then 'loading' else 'unloading' end::public.truck_operation as op,
                             (10 + floor(random() * 50))::int as w,
                             (30 + floor(random() * 45))::int as sv) x
  cross join lateral (select case when x.op = 'loading' then 'bottles'
                                  when random() + 0 * g < 0.75 then 'raw_material' else 'bottles' end::public.cargo_kind as cargo) c;

-- Seeding fires lots of trigger notifications; keep only the latest few
delete from public.notifications where id not in (select id from public.notifications order by created_at desc limit 25);
