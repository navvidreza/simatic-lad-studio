-- Supabase schema for the free-hosting auth/admin API (server/store.ts).
-- Run once in the Supabase SQL editor (free project), then set
-- SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Netlify env vars.
-- Table names must match server/store.ts exactly.
--
-- SECURITY (2026-12-10): Row Level Security is ON for all tables.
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
  vip_requested_at bigint,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'suspended', 'rejected')),
  expires_at bigint,
  created_at bigint not null,
  updated_at bigint not null
);

alter table public.app_users
  add column if not exists vip_requested_at bigint;

create table if not exists public.app_sessions (
  token_hash text primary key,
  username text not null,
  account_key text not null,
  is_vip boolean not null default false,
  created_at bigint not null,
  expires_at bigint not null
);

create table if not exists public.builtin_admin_overrides (
  builtin_key text primary key
    check (builtin_key in ('navid', 'matin')),
  username text not null,
  gmail text,
  salt text,
  hash_hex text,
  updated_at bigint not null
);

create table if not exists public.profile_change_requests (
  id text primary key,
  requester_type text not null
    check (requester_type in ('user', 'builtin_admin')),
  requester_id text not null,
  current_username text not null,
  current_gmail text,
  requested_username text,
  requested_gmail text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  rejection_reason text,
  created_at bigint not null,
  decided_at bigint,
  decided_by text
);

create table if not exists public.password_reset_requests (
  id text primary key,
  identifier text not null,
  matched_user_id text,
  matched_builtin_key text
    check (matched_builtin_key is null or matched_builtin_key in ('navid', 'matin')),
  ip_hash text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'done')),
  created_at bigint not null,
  updated_at bigint not null,
  expires_at bigint not null,
  resolved_at bigint
);

-- Row Level Security: on, with no policies (deny-all for anon/authenticated
-- keys). Only the service-role key (used by the API server) bypasses RLS.
alter table public.app_users enable row level security;
alter table public.app_sessions enable row level security;
alter table public.builtin_admin_overrides enable row level security;
alter table public.profile_change_requests enable row level security;
alter table public.password_reset_requests enable row level security;

-- Usernames must be unique (the API enforces this too, but the database
-- is the last line of defence against a race between two sign-ups).
create unique index if not exists app_users_username_unique
  on public.app_users (username);

create unique index if not exists builtin_admin_overrides_username_unique
  on public.builtin_admin_overrides (username);

-- Session cleanup / expiry lookups filter on expires_at.
create index if not exists app_sessions_expires_at_idx
  on public.app_sessions (expires_at);

create index if not exists profile_change_requests_requester_idx
  on public.profile_change_requests (requester_type, requester_id, created_at desc);

create index if not exists profile_change_requests_status_idx
  on public.profile_change_requests (status, created_at desc);

-- Password reset request indexes (status/created_at, identifier, matched ids, ip hash)
create index if not exists password_reset_requests_status_idx
  on public.password_reset_requests (status, created_at desc);

create index if not exists password_reset_requests_identifier_idx
  on public.password_reset_requests (identifier, created_at desc);

create index if not exists password_reset_requests_matched_user_idx
  on public.password_reset_requests (matched_user_id, created_at desc);

create index if not exists password_reset_requests_matched_builtin_idx
  on public.password_reset_requests (matched_builtin_key, created_at desc);

create index if not exists password_reset_requests_ip_hash_idx
  on public.password_reset_requests (ip_hash, created_at desc);

-- Enforce at most one active pending password reset request per account
create unique index if not exists password_reset_requests_one_pending_user
  on public.password_reset_requests (matched_user_id)
  where status = 'pending' and matched_user_id is not null;

create unique index if not exists password_reset_requests_one_pending_builtin
  on public.password_reset_requests (matched_builtin_key)
  where status = 'pending' and matched_builtin_key is not null;

create unique index if not exists password_reset_requests_one_pending_unmatched_id
  on public.password_reset_requests (identifier)
  where status = 'pending' and matched_user_id is null and matched_builtin_key is null;

-- No foreign key from app_sessions to app_users on purpose: built-in
-- admin sessions (navid / matin) have no row in app_users, and their
-- account_key is the stable internal builtin_key ('navid' or 'matin'),
-- not a gmail. Enforcing an FK would break admin login. The API deletes
-- a user's sessions when the account is deleted, suspended or rejected.

-- Tables created outside the dashboard need explicit grants for the
-- service-role key used by the API (RLS still denies anon/authenticated).
grant select, insert, update, delete
  on public.app_users, public.app_sessions, public.builtin_admin_overrides,
     public.profile_change_requests, public.password_reset_requests
  to service_role;

-- Cloud project sync (one row per account project, soft delete).
create table if not exists public.user_projects (
  account_key text not null,
  project_id text not null,
  name text not null,
  snapshot jsonb not null,
  updated_at bigint not null,
  deleted_at bigint,
  primary key (account_key, project_id)
);
alter table public.user_projects enable row level security;
grant select, insert, update, delete on public.user_projects to service_role;
create index if not exists user_projects_account_idx
  on public.user_projects (account_key, updated_at desc);

-- Email OTP sign-in codes. Only a peppered hash of the 6-digit code is
-- stored; rows are consumed atomically through used_at.
create table if not exists public.email_otp_codes (
  id text primary key,
  email text not null,
  code_hash text not null,
  expires_at bigint not null,
  used_at bigint,
  attempts int not null default 0,
  created_at bigint not null,
  ip_hash text
);
alter table public.email_otp_codes enable row level security;
grant select, insert, update, delete on public.email_otp_codes to service_role;
create index if not exists email_otp_codes_email_created_idx
  on public.email_otp_codes (email, created_at desc);
create index if not exists email_otp_codes_ip_created_idx
  on public.email_otp_codes (ip_hash, created_at desc);
create index if not exists email_otp_codes_expires_idx
  on public.email_otp_codes (expires_at);

-- One free 1-day VIP trial per normalized email, forever. Kept separate
-- from app_users so deleting an account cannot reset the trial.
create table if not exists public.email_trial_claims (
  email_hash text primary key,
  user_id text,
  claimed_at bigint not null
);
alter table public.email_trial_claims enable row level security;
grant select, insert, update, delete on public.email_trial_claims to service_role;
