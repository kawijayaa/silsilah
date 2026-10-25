-- Run before deploying shared login limits. Only the application service role
-- can access counters or call these functions. No family data is touched.
begin;
create table if not exists public.family_login_limits (
  key text primary key check (key ~ '^[a-f0-9]{64}$'),
  attempts integer not null check (attempts >= 0),
  expires bigint not null
);
create index if not exists family_login_limits_expiry on public.family_login_limits(expires);
alter table public.family_login_limits enable row level security;
revoke all on public.family_login_limits from public, anon, authenticated;
grant select, insert, update, delete on public.family_login_limits to service_role;

create or replace function public.reserve_family_login(p_keys text[], p_limits integer[])
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  now_ms bigint;
  bucket record;
  counter public.family_login_limits%rowtype;
  receipt jsonb := '[]'::jsonb;
  retry_after integer := 0;
begin
  if cardinality(p_keys) is distinct from 2 or cardinality(p_limits) is distinct from 2
    or p_keys[1] is null or p_keys[2] is null or p_keys[1] = p_keys[2]
    or p_limits[1] is null or p_limits[2] is null
    or p_limits[1] not between 1 and 100 or p_limits[2] not between 1 and 100 then
    raise exception 'Invalid login buckets';
  end if;
  now_ms := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  -- All callers take bucket locks in the same order. Insert/reset and capacity
  -- checks share one transaction, including across concurrent server instances.
  for bucket in select k, l from unnest(p_keys, p_limits) as inputs(k, l) order by k loop
    insert into public.family_login_limits as existing (key, attempts, expires)
      values (bucket.k, 0, now_ms + 300000)
      on conflict (key) do update set
        attempts = case when existing.expires <= now_ms then 0 else existing.attempts end,
        expires = case when existing.expires <= now_ms then now_ms + 300000 else existing.expires end
      returning * into counter;
    receipt := receipt || jsonb_build_array(jsonb_build_object('key', counter.key, 'expires', counter.expires));
    if counter.attempts >= bucket.l then
      retry_after := greatest(retry_after, ceil((counter.expires - now_ms) / 1000.0)::integer);
    end if;
  end loop;
  if retry_after = 0 then
    update public.family_login_limits set attempts = attempts + 1 where key = any(p_keys);
  end if;
  -- Bounded cleanup; skip rows another login has locked to avoid deadlocks.
  delete from public.family_login_limits where key in (
    select key from public.family_login_limits where expires <= now_ms
    order by expires limit 100 for update skip locked
  );
  return jsonb_build_object('retryAfter', retry_after, 'receipt', receipt);
end;
$$;

create or replace function public.release_family_login(p_receipt jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare entry record;
begin
  if jsonb_typeof(p_receipt) <> 'array' or jsonb_array_length(p_receipt) <> 2 then
    raise exception 'Invalid login receipt';
  end if;
  for entry in select * from jsonb_to_recordset(p_receipt) as items(key text, expires bigint) order by key loop
    -- An old successful attempt cannot remove a failure in a later window.
    update public.family_login_limits set attempts = greatest(0, attempts - 1)
      where key = entry.key and expires = entry.expires;
  end loop;
end;
$$;

revoke all on function public.reserve_family_login(text[], integer[]) from public, anon, authenticated;
revoke all on function public.release_family_login(jsonb) from public, anon, authenticated;
grant execute on function public.reserve_family_login(text[], integer[]) to service_role;
grant execute on function public.release_family_login(jsonb) to service_role;
commit;
