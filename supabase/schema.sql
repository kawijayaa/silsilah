-- Preserve data from an earlier installation when upgrading table names.
do $$
begin
  if to_regclass('public.poc_family') is not null and to_regclass('public.family_data') is null then
    alter table public.poc_family rename to family_data;
  end if;
  if to_regclass('public.poc_users') is not null and to_regclass('public.family_users') is null then
    alter table public.poc_users rename to family_users;
  end if;
end $$;

-- Run once in Supabase SQL Editor for private application storage.
-- The application uses a server-only service key and checks signed sessions/roles
-- in EVERY handler. This snapshot table is not the normalized production model.
create table if not exists public.family_data (
  id integer primary key check (id = 1),
  version integer not null,
  data jsonb not null
);
alter table public.family_data enable row level security;
revoke all on public.family_data from anon, authenticated;
-- No public/client policies: service-role access stays on the Next.js server.

-- Private account records: only server-side code accesses password hashes.
create table if not exists public.family_users (
  id uuid primary key,
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9._-]{2,49}$'),
  password_hash text not null,
  role text not null check (role in ('family', 'admin')),
  member_id text,
  active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Explicit assignments are separate from the last selected identity.
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='family_users' and column_name='member_ids') then
    alter table public.family_users add column member_ids text[];
    update public.family_users set member_ids = array[member_id] where member_id is not null;
  end if;
end $$;
alter table public.family_users enable row level security;
revoke all on public.family_users from anon, authenticated;
-- Supabase no longer grants this automatically on new projects.
grant select, insert, update, delete on public.family_data, public.family_users to service_role;
