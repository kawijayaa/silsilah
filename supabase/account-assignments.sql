-- Explicit assignments are separate from the last selected identity.
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='family_users' and column_name='member_ids') then
    alter table public.family_users add column member_ids text[];
    update public.family_users set member_ids = array[member_id] where member_id is not null;
  end if;
end $$;
