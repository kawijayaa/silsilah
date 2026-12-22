-- Run after device-sessions.sql and before deploying trusted helpers and recovery codes.
-- Only the application's service role reads these tables. Recovery codes are stored as
-- SHA-256 hashes; a database leak does not reveal usable codes.
begin;
create table if not exists public.family_helpers (
  id uuid primary key,
  account_id uuid not null references public.family_users(id) on delete cascade,
  helper_id uuid not null references public.family_users(id) on delete cascade,
  created_at bigint not null,
  unique (account_id, helper_id),
  check (account_id <> helper_id)
);
create index if not exists family_helpers_helper on public.family_helpers(helper_id);

create table if not exists public.family_recovery_codes (
  id uuid primary key,
  account_id uuid not null references public.family_users(id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[a-f0-9]{64}$'),
  created_by text not null,
  created_at bigint not null,
  used_at bigint
);
create index if not exists family_recovery_codes_account on public.family_recovery_codes(account_id);

create table if not exists public.family_access_events (
  id uuid primary key,
  account_id uuid not null references public.family_users(id) on delete cascade,
  kind text not null,
  actor text not null,
  detail text not null,
  device_id uuid,
  created_at bigint not null,
  seen_at bigint
);
create index if not exists family_access_events_account
  on public.family_access_events(account_id, created_at desc);

alter table public.family_helpers enable row level security;
alter table public.family_recovery_codes enable row level security;
alter table public.family_access_events enable row level security;
revoke all on public.family_helpers, public.family_recovery_codes, public.family_access_events
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.family_helpers, public.family_recovery_codes, public.family_access_events to service_role;
commit;
