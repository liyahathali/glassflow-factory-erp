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
