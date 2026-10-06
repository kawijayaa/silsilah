-- Run in Supabase SQL Editor before deploying the Storage photo implementation.
-- Images are optimized by the server; no paid image-transformation service needed.
begin;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('family-photos', 'family-photos', false, 1048576, array['image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Even existing broad policies cannot expose this bucket to Supabase clients.
-- App sessions are checked by Next.js; only its service-role key accesses Storage.
drop policy if exists family_photos_server_only on storage.objects;
create policy family_photos_server_only on storage.objects
as restrictive for all to anon, authenticated
using (bucket_id <> 'family-photos')
with check (bucket_id <> 'family-photos');
commit;
