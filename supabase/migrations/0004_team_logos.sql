-- Team logo storage bucket with manager-only writes and public reads.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'team-logos',
  'team-logos',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Public visitors need to see logos on tournament pages.
drop policy if exists "Team logos are publicly readable" on storage.objects;
create policy "Team logos are publicly readable"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'team-logos');

-- Only staff with teams.manage can upload, replace or remove team logos.
drop policy if exists "Managers can upload team logos" on storage.objects;
create policy "Managers can upload team logos"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'team-logos'
  and split_part(name, '/', 1) = 'teams'
  and public.has_permission('teams.manage')
);

drop policy if exists "Managers can replace team logos" on storage.objects;
create policy "Managers can replace team logos"
on storage.objects for update
to authenticated
using (
  bucket_id = 'team-logos'
  and split_part(name, '/', 1) = 'teams'
  and public.has_permission('teams.manage')
)
with check (
  bucket_id = 'team-logos'
  and split_part(name, '/', 1) = 'teams'
  and public.has_permission('teams.manage')
);

drop policy if exists "Managers can delete team logos" on storage.objects;
create policy "Managers can delete team logos"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'team-logos'
  and split_part(name, '/', 1) = 'teams'
  and public.has_permission('teams.manage')
);
