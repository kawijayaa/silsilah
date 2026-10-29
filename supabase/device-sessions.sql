-- Run before deploying invite links, device sessions and passkeys.
-- Only the application's service role reads these tables. Tokens are stored as
-- SHA-256 hashes; a database leak does not reveal usable invite links or cookies.
begin;
create table if not exists public.family_invites (
  id uuid primary key,
  account_id uuid not null references public.family_users(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  created_by text not null,
  created_at bigint not null,
  expires_at bigint not null,
  used_at bigint,
  device_id uuid
);
create index if not exists family_invites_account on public.family_invites(account_id);

create table if not exists public.family_devices (
  id uuid primary key,
  account_id uuid not null references public.family_users(id) on delete cascade,
  method text not null check (method in ('invite', 'passkey')),
  label text not null,
  token_hash text not null check (token_hash ~ '^[a-f0-9]{64}$'),
  pending_hash text check (pending_hash ~ '^[a-f0-9]{64}$'),
  previous_hash text check (previous_hash ~ '^[a-f0-9]{64}$'),
  created_at bigint not null,
  last_seen_at bigint not null,
  rotated_at bigint not null,
  expires_at bigint not null,
  idle_ms bigint not null,
  revoked_at bigint
);
create index if not exists family_devices_account on public.family_devices(account_id);

create table if not exists public.family_passkeys (
  id text primary key,
  account_id uuid not null references public.family_users(id) on delete cascade,
  public_key text not null,
  counter bigint not null,
  transports text[],
  label text not null,
  created_at bigint not null,
  last_used_at bigint
);
create index if not exists family_passkeys_account on public.family_passkeys(account_id);

alter table public.family_invites enable row level security;
alter table public.family_devices enable row level security;
alter table public.family_passkeys enable row level security;
revoke all on public.family_invites, public.family_devices, public.family_passkeys
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.family_invites, public.family_devices, public.family_passkeys to service_role;
commit;
