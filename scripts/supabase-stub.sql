-- Minimal stand-ins for Supabase internals so migrations can be tested on plain PostgreSQL (CI / local check).
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create extension if not exists pgcrypto;
do $$ begin create publication supabase_realtime; exception when duplicate_object then null; end $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
