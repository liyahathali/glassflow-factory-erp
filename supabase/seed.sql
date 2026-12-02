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

