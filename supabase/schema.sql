-- Supabase schema for the free-hosting auth/admin API (server/store.ts).
-- Run once in the Supabase SQL editor (free project), then set
-- SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Render env vars.
-- No Supabase account/project exists yet: Navid (or the parent agent,
-- with Navid's sign-in authorisation) must create the free project first.
-- Table names must match server/store.ts exactly.

create table if not exists public.app_users (
  id text primary key,
  full_name text not null,
  gmail text not null unique,
  username text not null,
  salt text not null,
  hash_hex text not null,
  is_vip boolean not null default false,
  vip_requested boolean not null default false,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'suspended', 'rejected')),
  expires_at bigint,
  created_at bigint not null,
  updated_at bigint not null
);

create table if not exists public.app_sessions (
  token_hash text primary key,
  username text not null,
  account_key text not null,
  is_vip boolean not null default false,
  created_at bigint not null,
  expires_at bigint not null
);

-- The API uses the service-role key, so Row Level Security must stay OFF
-- for these tables (or be disabled): the anon key is never used by the API.
-- Do NOT expose the service-role key in the frontend or in git.
