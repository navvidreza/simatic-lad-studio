-- Supabase schema for the free-hosting auth/admin API (server/store.ts).
-- Run once in the Supabase SQL editor (free project), then set
-- SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Netlify env vars.
-- Table names must match server/store.ts exactly.
--
-- SECURITY (2026-12-10): Row Level Security is ON for both tables.
-- The API uses the service-role key, which BYPASSES RLS, so the API
-- keeps working. The anon (public) key can read/write NOTHING unless a
-- policy allows it — and there are no policies, so a leaked anon key
-- cannot read password hashes or approve accounts.
-- Run this file again on an existing project: every statement is
-- idempotent (IF NOT EXISTS / ALTER ... ENABLE is safe to re-run).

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

-- Row Level Security: on, with no policies (deny-all for anon/authenticated
-- keys). Only the service-role key (used by the API server) bypasses RLS.
alter table public.app_users enable row level security;
alter table public.app_sessions enable row level security;

-- Usernames must be unique (the API enforces this too, but the database
-- is the last line of defence against a race between two sign-ups).
create unique index if not exists app_users_username_unique
  on public.app_users (username);

-- Session cleanup / expiry lookups filter on expires_at.
create index if not exists app_sessions_expires_at_idx
  on public.app_sessions (expires_at);

-- No foreign key from app_sessions to app_users on purpose: built-in
-- admin sessions (navid / matin) have no row in app_users, and their
-- account_key is the username, not a gmail. Enforcing an FK would break
-- admin login. The API deletes a user's sessions when the account is
-- deleted, suspended or rejected (see server/app.ts).
