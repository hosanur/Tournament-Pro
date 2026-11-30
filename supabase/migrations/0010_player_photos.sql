-- Player photo storage bucket with manager-only writes and public reads.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'player-photos',
  'player-photos',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Public visitors need to see player photos on tournament pages.
drop policy if exists "Player photos are publicly readable" on storage.objects;
create policy "Player photos are publicly readable"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'player-photos');

-- Only staff with players.manage can upload, replace or remove player photos.
drop policy if exists "Managers can upload player photos" on storage.objects;
create policy "Managers can upload player photos"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'player-photos'
  and split_part(name, '/', 1) = 'players'
  and public.has_permission('players.manage')
);

drop policy if exists "Managers can replace player photos" on storage.objects;
create policy "Managers can replace player photos"
on storage.objects for update
to authenticated
using (
  bucket_id = 'player-photos'
  and split_part(name, '/', 1) = 'players'
  and public.has_permission('players.manage')
)
with check (
  bucket_id = 'player-photos'
  and split_part(name, '/', 1) = 'players'
  and public.has_permission('players.manage')
);

drop policy if exists "Managers can delete player photos" on storage.objects;
create policy "Managers can delete player photos"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'player-photos'
  and split_part(name, '/', 1) = 'players'
  and public.has_permission('players.manage')
);
