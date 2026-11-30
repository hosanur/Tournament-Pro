-- Harden organizer scoping after 0014.
--
-- 0014 granted organizers platform-wide view permissions for several resources
-- and then relied on those same permissions in RLS policies. That let an
-- organizer read every registration/payment even though write RPCs were
-- correctly scoped. This migration separates "global staff" from "scoped
-- organizer" and rewrites the affected read policies.

create or replace function public.is_global_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.users
     where uid = auth.uid()
       and status = 'active'
       and role in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator')
  );
$$;

create or replace function public.is_scoped_organizer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.users
     where uid = auth.uid()
       and status = 'active'
       and role = 'organizer'
  );
$$;

revoke all on function public.is_global_staff() from public;
revoke all on function public.is_scoped_organizer() from public;
grant execute on function public.is_global_staff() to anon, authenticated;
grant execute on function public.is_scoped_organizer() to anon, authenticated;

-- Areas: active areas are public; inactive areas are staff-only.
drop policy if exists areas_select on public.areas;
create policy areas_select on public.areas
  for select using (
    is_active
    or (public.is_global_staff() and public.has_permission('areas.view'))
  );

-- Organizers: global staff may see all; an organizer sees only its own profile.
drop policy if exists organizers_select on public.organizers;
create policy organizers_select on public.organizers
  for select to authenticated
  using (
    id = public.current_organizer_id()
    or (public.is_global_staff() and public.has_permission('organizers.view'))
  );

-- Tournaments: public events stay public; private/scoped events require either
-- global staff access or an explicit organizer assignment.
drop policy if exists tournaments_select on public.tournaments;
create policy tournaments_select on public.tournaments
  for select using (
    visibility = 'public'
    or (
      public.tournament_is_assigned(id)
      and (public.is_global_staff() or public.is_scoped_organizer())
    )
  );

-- Registrations: a player sees its own rows, global staff see their scoped
-- rows, and an organizer sees only rows for assigned tournaments.
drop policy if exists registrations_select on public.registrations;
create policy registrations_select on public.registrations
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_super_admin()
    or (public.is_global_staff() and public.has_permission('registrations.view'))
    or (public.is_scoped_organizer() and public.tournament_is_assigned(tournament_id))
  );

-- Payment ledger: same scope as registrations, keyed to payments.view.
drop policy if exists registration_payments_select on public.registration_payments;
create policy registration_payments_select on public.registration_payments
  for select to authenticated
  using (
    public.is_super_admin()
    or (public.is_global_staff() and public.has_permission('payments.view'))
    or (public.is_scoped_organizer() and public.tournament_is_assigned(tournament_id))
  );

-- Screenshot reads: guests can reopen their own upload, global staff follow
-- their permission, and organizers only reach guests/<token>/<assigned tournament>/... .
drop policy if exists "Payment screenshots: owner or staff can read" on storage.objects;
create policy "Payment screenshots: owner or staff can read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'payment-screenshots'
    and (
      split_part(name, '/', 1) = auth.uid()::text
      or (
        public.is_global_staff()
        and public.has_permission('registrations.view')
      )
      or (
        public.is_scoped_organizer()
        and public.has_permission('registrations.view')
        and split_part(name, '/', 1) = 'guests'
        and split_part(name, '/', 3) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        and public.tournament_is_assigned(split_part(name, '/', 3)::uuid)
      )
    )
  );

drop policy if exists "Payment screenshots: owner or manager can remove" on storage.objects;
create policy "Payment screenshots: owner or manager can remove" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'payment-screenshots'
    and (
      split_part(name, '/', 1) = auth.uid()::text
      or (
        public.is_global_staff()
        and public.has_permission('registrations.manage')
      )
      or (
        public.is_scoped_organizer()
        and public.has_permission('registrations.manage')
        and split_part(name, '/', 1) = 'guests'
        and split_part(name, '/', 3) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        and public.tournament_is_assigned(split_part(name, '/', 3)::uuid)
      )
    )
  );
