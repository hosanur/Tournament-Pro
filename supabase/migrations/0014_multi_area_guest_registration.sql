-- Tournament Pro — multi-area, guest-first registration with per-organizer payments.
-- Safe to re-run. Apply after 0013_fix_registration_stats.sql.
--
-- Players do not need an account. Payment details come only from the organizer
-- assigned to the selected tournament, and all privileged writes happen through
-- SECURITY DEFINER RPCs. Organizers are scoped to their assigned tournaments.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Roles: add an invite-only, scoped organizer role
-- ---------------------------------------------------------------------------

do $$
declare
  v_constraint text;
begin
  for v_constraint in
    select conname
      from pg_constraint
     where conrelid = 'public.users'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.users drop constraint %I', v_constraint);
  end loop;

  for v_constraint in
    select conname
      from pg_constraint
     where conrelid = 'public.invitations'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.invitations drop constraint %I', v_constraint);
  end loop;
end $$;

alter table public.users
  add constraint users_role_check
  check (role in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator', 'organizer', 'public_viewer'));

alter table public.invitations
  add constraint invitations_role_check
  check (role in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator', 'organizer'));

-- ---------------------------------------------------------------------------
-- Areas and organizers
-- ---------------------------------------------------------------------------

create table if not exists public.areas (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text not null default '',
  city text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists areas_lower_name_idx on public.areas (lower(btrim(name)));

insert into public.areas (name, slug, description, city, is_active) values
  ('Dhaka', 'dhaka', 'Dhaka area tournaments', 'Dhaka', true),
  ('Chittagong', 'chittagong', 'Chittagong area tournaments', 'Chittagong', true),
  ('Sylhet', 'sylhet', 'Sylhet area tournaments', 'Sylhet', true),
  ('Rajshahi', 'rajshahi', 'Rajshahi area tournaments', 'Rajshahi', true),
  ('Khulna', 'khulna', 'Khulna area tournaments', 'Khulna', true)
on conflict (slug) do update
   set name = excluded.name,
       city = excluded.city,
       is_active = true,
       updated_at = now();

create table if not exists public.organizers (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas(id) on delete restrict,
  name text not null,
  phone text not null default '',
  email text not null default '',
  bkash_number text not null default '',
  nagad_number text not null default '',
  rocket_number text not null default '',
  bank_details text not null default '',
  gateway_provider text not null default 'none',
  gateway_mode text not null default 'disabled',
  gateway_store_id text not null default '',
  -- A reference to a server-side secret name, never an API secret itself.
  gateway_secret_ref text not null default '',
  payment_editable boolean not null default false,
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  alter table public.organizers
    add constraint organizers_gateway_provider_check
    check (gateway_provider in ('none', 'sslcommerz', 'bkash', 'nagad', 'rocket', 'other'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.organizers
    add constraint organizers_gateway_mode_check
    check (gateway_mode in ('disabled', 'sandbox', 'live'));
exception when duplicate_object then null;
end $$;

create index if not exists organizers_area_id_idx on public.organizers (area_id);
create index if not exists organizers_created_at_idx on public.organizers (created_at desc);

alter table public.users
  add column if not exists organizer_id uuid references public.organizers(id) on delete set null;

create unique index if not exists users_one_organizer_link
  on public.users (organizer_id) where organizer_id is not null;

-- ---------------------------------------------------------------------------
-- Tournament area/organizer assignment
-- ---------------------------------------------------------------------------

alter table public.tournaments
  add column if not exists area_id uuid references public.areas(id) on delete restrict,
  add column if not exists organizer_id uuid references public.organizers(id) on delete restrict;

update public.tournaments t
   set area_id = (select id from public.areas where slug = 'dhaka')
 where t.area_id is null;

create index if not exists tournaments_area_id_idx on public.tournaments (area_id);
create index if not exists tournaments_organizer_id_idx on public.tournaments (organizer_id);

-- ---------------------------------------------------------------------------
-- Guest-capable registrations
-- ---------------------------------------------------------------------------

alter table public.registrations
  add column if not exists is_guest boolean not null default true,
  add column if not exists player_details text not null default '',
  add column if not exists area_id uuid references public.areas(id) on delete restrict,
  add column if not exists organizer_id uuid references public.organizers(id) on delete restrict,
  add column if not exists phone_digits text not null default '';

alter table public.registrations alter column user_id drop not null;
alter table public.registrations alter column email set default '';

update public.registrations
   set is_guest = false
 where user_id is not null;

update public.registrations r
   set phone_digits = regexp_replace(coalesce(r.phone, ''), '\D', '', 'g'),
       area_id = coalesce(r.area_id, t.area_id),
       organizer_id = coalesce(r.organizer_id, t.organizer_id)
  from public.tournaments t
 where t.id = r.tournament_id;

create index if not exists registrations_phone_digits_idx on public.registrations (phone_digits);
create index if not exists registrations_area_id_idx on public.registrations (area_id);
create index if not exists registrations_organizer_id_idx on public.registrations (organizer_id);

create unique index if not exists registrations_one_active_guest_phone
  on public.registrations (tournament_id, phone_digits)
  where status not in ('cancelled', 'rejected') and is_guest;

create unique index if not exists registrations_one_active_guest_game_id
  on public.registrations (tournament_id, lower(btrim(game_id)))
  where status not in ('cancelled', 'rejected') and is_guest;

-- ---------------------------------------------------------------------------
-- Separate payment ledger: one row per submission attempt, per tournament
-- ---------------------------------------------------------------------------

create table if not exists public.registration_payments (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  organizer_id uuid references public.organizers(id) on delete set null,
  attempt integer not null default 1,
  payment_method text not null,
  payment_number text not null default '',
  transaction_id text not null,
  screenshot_path text not null,
  amount numeric(12, 2) not null,
  status text not null default 'pending',
  review_note text,
  submitted_by uuid,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  alter table public.registration_payments
    add constraint registration_payments_status_check
    check (status in ('pending', 'approved', 'rejected'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.registration_payments
    add constraint registration_payments_method_check
    check (payment_method in ('bKash', 'Nagad', 'Rocket', 'Bank Transfer', 'Bank Card'));
exception when duplicate_object then null;
end $$;

create index if not exists registration_payments_registration_id_idx
  on public.registration_payments (registration_id, attempt desc);
create index if not exists registration_payments_tournament_id_idx
  on public.registration_payments (tournament_id, created_at desc);
create index if not exists registration_payments_status_idx
  on public.registration_payments (status);

-- Backfill existing rows once, keeping only the first row for any legacy duplicate TrxID.
insert into public.registration_payments (
  registration_id, tournament_id, organizer_id, attempt, payment_method,
  payment_number, transaction_id, screenshot_path, amount, status,
  submitted_by, created_at, updated_at
)
select
  ranked.id, ranked.tournament_id, ranked.organizer_id, 1, ranked.payment_method,
  coalesce(ranked.payment_number, ''), ranked.transaction_id,
  coalesce(ranked.screenshot_path, ''), ranked.amount,
  case ranked.payment_status when 'paid' then 'approved' when 'failed' then 'rejected' else 'pending' end,
  ranked.user_id, ranked.created_at, ranked.updated_at
from (
  select r.*,
         row_number() over (
           partition by r.payment_method, upper(btrim(r.transaction_id))
           order by r.created_at, r.id
         ) as rn
    from public.registrations r
) ranked
where ranked.rn = 1
  and not exists (
    select 1 from public.registration_payments p where p.registration_id = ranked.id
  );

create unique index if not exists registration_payments_unique_transaction
  on public.registration_payments (payment_method, upper(btrim(transaction_id)));

-- The legacy registration-level TrxID index would reject the new ledger rows.
drop index if exists public.registrations_unique_live_transaction;

-- ---------------------------------------------------------------------------
-- Shared permission matrix and scoped helpers
-- ---------------------------------------------------------------------------

create or replace function public.has_permission(p_permission text)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  v_role text;
  v_status text;
  v_overrides jsonb;
  v_override boolean;
begin
  select role, status, permission_overrides
    into v_role, v_status, v_overrides
    from public.users where uid = auth.uid() limit 1;

  if v_role is null or v_status is distinct from 'active' then
    return false;
  end if;

  if v_role = 'super_admin' then
    return true;
  end if;

  if v_overrides is not null then
    v_override := (v_overrides ->> p_permission)::boolean;
    if v_override is not null then
      return v_override;
    end if;
  end if;

  if v_role = 'tournament_admin' then
    return p_permission in (
      'admin.access', 'tournaments.view', 'tournaments.create', 'tournaments.update',
      'tournaments.delete', 'fixtures.view', 'fixtures.manage', 'matches.view',
      'matches.operate', 'teams.view', 'teams.manage', 'players.view', 'players.manage',
      'announcements.view', 'announcements.manage', 'content.view', 'users.view',
      'invitations.view', 'settings.view', 'registrations.view', 'registrations.manage',
      'areas.view', 'organizers.view', 'payments.view', 'payments.manage', 'revenue.view'
    );
  elsif v_role = 'fixture_manager' then
    return p_permission in (
      'admin.access', 'tournaments.view', 'fixtures.view', 'fixtures.manage',
      'matches.view', 'teams.view', 'players.view', 'announcements.view',
      'settings.view', 'registrations.view', 'areas.view', 'organizers.view', 'revenue.view'
    );
  elsif v_role = 'match_operator' then
    return p_permission in (
      'admin.access', 'tournaments.view', 'fixtures.view', 'matches.view',
      'matches.operate', 'teams.view', 'players.view', 'announcements.view',
      'registrations.view', 'areas.view', 'organizers.view'
    );
  elsif v_role = 'organizer' then
    return p_permission in (
      'admin.access', 'tournaments.view', 'registrations.view', 'registrations.manage',
      'areas.view', 'organizers.view', 'payments.view', 'payments.manage',
      'revenue.view', 'organizer.access'
    );
  elsif v_role = 'public_viewer' then
    return p_permission in (
      'tournaments.view', 'fixtures.view', 'matches.view', 'teams.view',
      'players.view', 'announcements.view', 'content.view', 'areas.view'
    );
  end if;

  return false;
end;
$$;

create or replace function public.sanitize_overrides(p_overrides jsonb)
returns jsonb
language sql immutable set search_path = public
as $$
  select coalesce(jsonb_object_agg(item.key, item.value), '{}'::jsonb)
  from jsonb_each(coalesce(p_overrides, '{}'::jsonb)) as item(key, value)
  where item.key in (
    'admin.access', 'tournaments.view', 'tournaments.create', 'tournaments.update',
    'tournaments.delete', 'fixtures.view', 'fixtures.manage', 'matches.view',
    'matches.operate', 'teams.view', 'teams.manage', 'players.view', 'players.manage',
    'announcements.view', 'announcements.manage', 'content.view', 'content.manage',
    'users.view', 'users.manage', 'invitations.view', 'invitations.manage',
    'settings.view', 'settings.manage', 'audit.view',
    'registrations.view', 'registrations.manage', 'areas.view', 'areas.manage',
    'organizers.view', 'organizers.manage', 'payments.view', 'payments.manage',
    'revenue.view', 'organizer.access'
  )
  and jsonb_typeof(item.value) = 'boolean';
$$;

create or replace function public.get_permission_catalog()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_actor public.users;
begin
  select * into v_actor from public.users where uid = auth.uid();
  if not found or v_actor.status <> 'active' or not public.has_permission('admin.access') then
    raise exception 'This action requires a staff role.' using errcode = '42501';
  end if;

  return jsonb_build_array(
    jsonb_build_object('permission', 'admin.access', 'label', 'Access admin console'),
    jsonb_build_object('permission', 'tournaments.view', 'label', 'View tournaments'),
    jsonb_build_object('permission', 'tournaments.create', 'label', 'Create tournaments'),
    jsonb_build_object('permission', 'tournaments.update', 'label', 'Edit tournaments'),
    jsonb_build_object('permission', 'tournaments.delete', 'label', 'Delete tournaments'),
    jsonb_build_object('permission', 'registrations.view', 'label', 'View registrations'),
    jsonb_build_object('permission', 'registrations.manage', 'label', 'Verify payments and approve registrations'),
    jsonb_build_object('permission', 'areas.view', 'label', 'View tournament areas'),
    jsonb_build_object('permission', 'areas.manage', 'label', 'Add, edit and delete areas'),
    jsonb_build_object('permission', 'organizers.view', 'label', 'View organizers'),
    jsonb_build_object('permission', 'organizers.manage', 'label', 'Add, edit and assign organizers'),
    jsonb_build_object('permission', 'payments.view', 'label', 'View payment transactions'),
    jsonb_build_object('permission', 'payments.manage', 'label', 'Review payment transactions'),
    jsonb_build_object('permission', 'revenue.view', 'label', 'View revenue reports'),
    jsonb_build_object('permission', 'organizer.access', 'label', 'Access assigned organizer desk'),
    jsonb_build_object('permission', 'teams.view', 'label', 'View teams'),
    jsonb_build_object('permission', 'teams.manage', 'label', 'Manage teams'),
    jsonb_build_object('permission', 'players.view', 'label', 'View players'),
    jsonb_build_object('permission', 'players.manage', 'label', 'Manage players and captains'),
    jsonb_build_object('permission', 'fixtures.view', 'label', 'View fixtures'),
    jsonb_build_object('permission', 'fixtures.manage', 'label', 'Manage fixtures'),
    jsonb_build_object('permission', 'matches.view', 'label', 'View matches'),
    jsonb_build_object('permission', 'matches.operate', 'label', 'Operate live matches'),
    jsonb_build_object('permission', 'announcements.view', 'label', 'View announcements'),
    jsonb_build_object('permission', 'announcements.manage', 'label', 'Manage announcements'),
    jsonb_build_object('permission', 'content.view', 'label', 'View website content'),
    jsonb_build_object('permission', 'content.manage', 'label', 'Edit website content'),
    jsonb_build_object('permission', 'users.view', 'label', 'View users'),
    jsonb_build_object('permission', 'users.manage', 'label', 'Manage users and roles'),
    jsonb_build_object('permission', 'invitations.view', 'label', 'View invitations'),
    jsonb_build_object('permission', 'invitations.manage', 'label', 'Invite and revoke team members'),
    jsonb_build_object('permission', 'settings.view', 'label', 'View settings'),
    jsonb_build_object('permission', 'settings.manage', 'label', 'Change settings'),
    jsonb_build_object('permission', 'audit.view', 'label', 'View audit log')
  );
end;
$$;

create or replace function public.is_super_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.users
     where uid = auth.uid()
       and status = 'active'
       and role = 'super_admin'
       and lower(coalesce(email, '')) = 'hossenahmedjony@gmail.com'
  );
$$;

create or replace function public.current_organizer_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select u.organizer_id
    from public.users u
   where u.uid = auth.uid()
     and u.status = 'active'
   limit 1;
$$;

create or replace function public.tournament_is_assigned(p_tournament_id uuid)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  v_actor public.users;
begin
  if public.is_super_admin() then
    return true;
  end if;

  select * into v_actor from public.users where uid = auth.uid() and status = 'active';
  if not found then
    return false;
  end if;

  -- Global staff keep their existing platform-wide access.
  if v_actor.role <> 'organizer' then
    return public.has_permission('registrations.view')
       or public.has_permission('tournaments.view')
       or public.has_permission('payments.view');
  end if;

  if v_actor.organizer_id is not null then
    return exists (
      select 1 from public.tournaments
       where id = p_tournament_id and organizer_id = v_actor.organizer_id
    );
  end if;

  return coalesce(v_actor.tournament_ids, '{}'::text[]) @> array[p_tournament_id::text];
end;
$$;

create or replace function public.require_super_admin()
returns public.users
language plpgsql stable security definer set search_path = public
as $$
declare
  v_actor public.users;
begin
  select * into v_actor from public.users where uid = auth.uid();
  if not found or v_actor.status <> 'active' or not public.is_super_admin() then
    raise exception 'Only the Super Admin can perform this action.' using errcode = '42501';
  end if;
  return v_actor;
end;
$$;

create or replace function public.require_scoped_registration_manager(p_tournament_id uuid)
returns public.users
language plpgsql stable security definer set search_path = public
as $$
declare
  v_actor public.users;
begin
  select * into v_actor from public.users where uid = auth.uid();
  if not found or v_actor.status <> 'active'
     or not (public.has_permission('registrations.manage') or public.has_permission('payments.manage')) then
    raise exception 'This action requires payment verification permission.' using errcode = '42501';
  end if;
  if not public.tournament_is_assigned(p_tournament_id) then
    raise exception 'You can only manage tournaments assigned to you.' using errcode = '42501';
  end if;
  return v_actor;
end;
$$;

create or replace function public.valid_phone_value(p_value text)
returns boolean
language sql immutable set search_path = public
as $$
  select p_value is null
      or btrim(p_value) = ''
      or regexp_replace(btrim(p_value), '\D', '', 'g') ~ '^[0-9]{8,15}$';
$$;

create or replace function public.organizer_payment_number(p_organizer_id uuid, p_payment_method text)
returns text
language sql stable security definer set search_path = public
as $$
  select case p_payment_method
    when 'bKash' then nullif(btrim(o.bkash_number), '')
    when 'Nagad' then nullif(btrim(o.nagad_number), '')
    when 'Rocket' then nullif(btrim(o.rocket_number), '')
    when 'Bank Transfer' then nullif(btrim(o.bank_details), '')
    else null
  end
  from public.organizers o
  where o.id = p_organizer_id;
$$;

revoke all on function public.is_super_admin() from public;
revoke all on function public.current_organizer_id() from public;
revoke all on function public.require_super_admin() from public;
revoke all on function public.require_scoped_registration_manager(uuid) from public;
revoke all on function public.valid_phone_value(text) from public;
revoke all on function public.organizer_payment_number(uuid, text) from public;
grant execute on function public.is_super_admin() to anon, authenticated;
grant execute on function public.current_organizer_id() to anon, authenticated;
grant execute on function public.tournament_is_assigned(uuid) to anon, authenticated;
grant execute on function public.require_super_admin() to authenticated;
grant execute on function public.require_scoped_registration_manager(uuid) to authenticated;
grant execute on function public.valid_phone_value(text) to authenticated;
grant execute on function public.organizer_payment_number(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Registration JSON (includes guest fields and status labels)
-- ---------------------------------------------------------------------------

create or replace function public.registration_json(p_row public.registrations)
returns jsonb
language sql stable set search_path = public
as $$
  select jsonb_build_object(
    'id', p_row.id,
    'registrationCode', p_row.registration_code,
    'tournamentId', p_row.tournament_id,
    'userId', p_row.user_id,
    'teamName', p_row.team_name,
    'captainName', p_row.captain_name,
    'playerName', p_row.captain_name,
    'playerDetails', p_row.player_details,
    'isGuest', p_row.is_guest,
    'areaId', p_row.area_id,
    'organizerId', p_row.organizer_id,
    'phone', p_row.phone,
    'phoneDigits', p_row.phone_digits,
    'email', coalesce(p_row.email, ''),
    'teamMembers', p_row.team_members,
    'gameId', p_row.game_id,
    'paymentMethod', p_row.payment_method,
    'paymentNumber', p_row.payment_number,
    'transactionId', p_row.transaction_id,
    'screenshotPath', p_row.screenshot_path,
    'amount', p_row.amount,
    'status', p_row.status,
    'statusLabel', case p_row.status
      when 'confirmed' then 'Approved'
      when 'rejected' then 'Rejected'
      when 'cancelled' then 'Cancelled'
      else 'Pending'
    end,
    'paymentStatus', p_row.payment_status,
    'paymentStatusLabel', case p_row.payment_status
      when 'paid' then 'Approved'
      when 'failed' then 'Rejected'
      else 'Pending'
    end,
    'paymentVerifiedAt', p_row.payment_verified_at,
    'reviewedAt', p_row.reviewed_at,
    'rejectionReason', p_row.rejection_reason,
    'version', p_row.version,
    'createdAt', p_row.created_at,
    'updatedAt', p_row.updated_at
  );
$$;

revoke all on function public.registration_json(public.registrations) from public;

-- ---------------------------------------------------------------------------
-- Invitations and approvals know about the organizer role
-- ---------------------------------------------------------------------------

create or replace function public.create_invitation(
  p_email text,
  p_role text,
  p_tournament_ids text[],
  p_expires_in_days integer
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor public.users;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_role text := lower(trim(coalesce(p_role, '')));
  v_days integer := least(90, greatest(1, coalesce(p_expires_in_days, 7)));
  v_token uuid := gen_random_uuid();
  v_id uuid;
  v_expires_at timestamptz := now() + make_interval(days => least(90, greatest(1, coalesce(p_expires_in_days, 7))));
begin
  select * into v_actor from public.users where uid = v_uid;
  if not found or v_actor.status <> 'active' or v_actor.role <> 'super_admin' then
    raise exception 'Only a super admin can perform this action.' using errcode = '42501';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if v_role not in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator', 'organizer') then
    raise exception 'Choose a valid staff role.' using errcode = '22023';
  end if;

  insert into public.invitations (
    email, role, status, token, tournament_ids, invited_by, invited_by_name, expires_at
  ) values (
    v_email, v_role, 'pending', v_token, coalesce(p_tournament_ids, '{}'::text[]),
    v_uid, coalesce(nullif(v_actor.display_name, ''), nullif(v_actor.email, ''), 'An administrator'),
    v_expires_at
  ) returning id into v_id;

  insert into public.audit_logs (action, actor_uid, actor_email, metadata)
  values (
    'invitation.created', v_uid, lower(v_actor.email),
    jsonb_build_object('email', v_email, 'role', v_role, 'expiresInDays', v_days)
  );

  return jsonb_build_object(
    'id', v_id, 'token', v_token::text, 'email', v_email,
    'role', v_role, 'expires_at', v_expires_at
  );
end;
$$;

create or replace function public.approve_user_access(p_uid uuid, p_role text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users;
  v_target public.users;
  v_role text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;

  select * into v_actor from public.users where uid = auth.uid();
  if not found
     or v_actor.status <> 'active'
     or v_actor.role <> 'super_admin'
     or lower(coalesce(v_actor.email, '')) <> 'hossenahmedjony@gmail.com' then
    raise exception 'Only hossenahmedjony@gmail.com can approve staff access.' using errcode = '42501';
  end if;

  select * into v_target from public.users where uid = p_uid for update;
  if v_target.uid is null then
    raise exception 'User not found.' using errcode = '22023';
  end if;
  if v_target.status <> 'pending' then
    raise exception 'Only pending accounts can be approved.' using errcode = 'P0001';
  end if;

  v_role := coalesce(nullif(lower(trim(coalesce(p_role, ''))), ''), v_target.role, 'public_viewer');
  if v_role not in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator', 'organizer', 'public_viewer') then
    raise exception 'Invalid role.' using errcode = '22023';
  end if;

  update public.users
     set role = v_role, status = 'active', updated_at = now()
   where uid = p_uid
  returning * into v_target;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'user.approved', auth.uid(), lower(v_actor.email), p_uid,
    jsonb_build_object('role', v_role, 'email', v_target.email)
  );

  return jsonb_build_object('uid', p_uid, 'role', v_role, 'status', 'active');
end;
$$;

create or replace function public.get_platform_stats()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_actor public.users;
  v_tournaments integer := 0;
  v_users integer := 0;
  v_staff integer := 0;
  v_pending integer := 0;
  v_pending_users integer := 0;
begin
  select * into v_actor from public.users where uid = auth.uid();
  if not found or v_actor.status <> 'active' or not public.has_permission('admin.access') then
    raise exception 'This action requires a staff role.' using errcode = '42501';
  end if;

  select count(*) into v_tournaments
    from public.tournaments
   where public.tournament_is_assigned(id);

  if public.is_super_admin() then
    select count(*) into v_users from public.users;
    select count(*) into v_staff from public.users
     where role in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator', 'organizer');
    select count(*) into v_pending from public.invitations where status = 'pending';
    select count(*) into v_pending_users from public.users where status = 'pending';
  end if;

  return jsonb_build_object(
    'total_users', v_users,
    'staff_users', v_staff,
    'pending_invitations', v_pending,
    'pending_users', v_pending_users,
    'tournaments', v_tournaments
  );
end;
$$;

revoke all on function public.create_invitation(text, text, text[], integer) from public;
revoke all on function public.approve_user_access(uuid, text) from public;
revoke all on function public.get_permission_catalog() from public;
revoke all on function public.get_platform_stats() from public;
grant execute on function public.create_invitation(text, text, text[], integer) to authenticated;
grant execute on function public.approve_user_access(uuid, text) to authenticated;
grant execute on function public.get_permission_catalog() to authenticated;
grant execute on function public.get_platform_stats() to authenticated;

-- ---------------------------------------------------------------------------
-- Public registration context: always the selected tournament's organizer
-- ---------------------------------------------------------------------------

create or replace function public.get_registration_context(p_tournament_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_tournament public.tournaments;
  v_area public.areas;
  v_organizer public.organizers;
  v_slot jsonb;
  v_has_payment boolean;
begin
  select * into v_tournament from public.tournaments
   where id = p_tournament_id and visibility = 'public';
  if not found then
    raise exception 'Tournament not found.' using errcode = '22023';
  end if;

  select * into v_area from public.areas where id = v_tournament.area_id;
  select * into v_organizer from public.organizers where id = v_tournament.organizer_id;
  v_slot := public.get_registration_slot_info(p_tournament_id);

  v_has_payment := v_organizer.id is not null and (
    nullif(btrim(coalesce(v_organizer.bkash_number, '')), '') is not null
    or nullif(btrim(coalesce(v_organizer.nagad_number, '')), '') is not null
    or nullif(btrim(coalesce(v_organizer.rocket_number, '')), '') is not null
    or nullif(btrim(coalesce(v_organizer.bank_details, '')), '') is not null
  );

  return v_slot || jsonb_build_object(
    'tournamentName', v_tournament.name,
    'location', v_tournament.location,
    'format', v_tournament.format,
    'areaId', v_tournament.area_id,
    'areaName', coalesce(nullif(btrim(coalesce(v_area.name, '')), ''), nullif(btrim(v_tournament.location), ''), 'Area TBA'),
    'organizerId', v_tournament.organizer_id,
    'organizerName', coalesce(nullif(btrim(coalesce(v_organizer.name, '')), ''), 'Organizer not assigned'),
    'organizerPhone', coalesce(nullif(btrim(coalesce(v_organizer.phone, '')), ''), ''),
    'paymentNumbers', jsonb_build_object(
      'bKash', nullif(btrim(coalesce(v_organizer.bkash_number, '')), ''),
      'Nagad', nullif(btrim(coalesce(v_organizer.nagad_number, '')), ''),
      'Rocket', nullif(btrim(coalesce(v_organizer.rocket_number, '')), ''),
      'Bank Transfer', nullif(btrim(coalesce(v_organizer.bank_details, '')), '')
    ),
    'hasPaymentConfig', v_has_payment,
    'gateway', jsonb_build_object(
      'provider', coalesce(v_organizer.gateway_provider, 'none'),
      'mode', coalesce(v_organizer.gateway_mode, 'disabled'),
      'storeId', nullif(btrim(coalesce(v_organizer.gateway_store_id, '')), ''),
      'enabled', coalesce(v_organizer.gateway_mode, 'disabled') <> 'disabled'
        and nullif(btrim(coalesce(v_organizer.gateway_store_id, '')), '') is not null
    ),
    'instructions', 'Send the exact entry fee to the number shown for this tournament. Copy the Transaction ID from the confirmation message, upload a screenshot, then submit. Your entry is confirmed only after the organizer verifies the transaction.'
  );
end;
$$;

revoke all on function public.get_registration_context(uuid) from public;
grant execute on function public.get_registration_context(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Guest registration, lookup and failed-payment resubmission
-- ---------------------------------------------------------------------------

create or replace function public.create_guest_registration(
  p_tournament_id uuid,
  p_player_name text,
  p_phone text,
  p_team_name text,
  p_game_id text,
  p_player_details text,
  p_payment_method text,
  p_transaction_id text,
  p_screenshot_path text
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_tournament public.tournaments;
  v_organizer public.organizers;
  v_slot jsonb;
  v_code text;
  v_phone_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_method text := btrim(coalesce(p_payment_method, ''));
  v_trx text := upper(btrim(coalesce(p_transaction_id, '')));
  v_payment_number text;
  v_row public.registrations;
begin
  select * into v_tournament from public.tournaments
   where id = p_tournament_id and visibility = 'public';
  if not found then
    raise exception 'Tournament not found.' using errcode = '22023';
  end if;

  v_slot := public.get_registration_slot_info(p_tournament_id);
  if (v_slot ->> 'isOpen')::boolean is not true then
    raise exception 'Registration is closed or all slots are filled for this tournament.' using errcode = 'P0001';
  end if;

  select * into v_organizer from public.organizers where id = v_tournament.organizer_id;
  if not found or not v_organizer.is_active then
    raise exception 'Payment details are not configured for this tournament yet.' using errcode = 'P0001';
  end if;

  if nullif(btrim(coalesce(p_player_name, '')), '') is null
     or nullif(btrim(coalesce(p_phone, '')), '') is null
     or nullif(btrim(coalesce(p_team_name, '')), '') is null
     or nullif(btrim(coalesce(p_game_id, '')), '') is null then
    raise exception 'Complete every required registration field.' using errcode = '22023';
  end if;
  if v_phone_digits !~ '^[0-9]{8,15}$' then
    raise exception 'Enter a valid phone number.' using errcode = '22023';
  end if;
  if length(btrim(p_game_id)) < 2 then
    raise exception 'Enter a valid Game ID.' using errcode = '22023';
  end if;
  if length(v_trx) < 4 then
    raise exception 'Enter the Transaction ID from your payment confirmation.' using errcode = '22023';
  end if;
  if v_method not in ('bKash', 'Nagad', 'Rocket', 'Bank Transfer') then
    raise exception 'Choose a supported payment method.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_screenshot_path, '')), '') is null
     or p_screenshot_path !~ '^guests/[a-f0-9]{32}/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.[a-z0-9]{3,5}$'
     or split_part(p_screenshot_path, '/', 3) <> p_tournament_id::text then
    raise exception 'Upload a payment screenshot for this tournament before submitting.' using errcode = '22023';
  end if;

  v_payment_number := public.organizer_payment_number(v_organizer.id, v_method);
  if v_payment_number is null then
    raise exception 'The organizer has not configured a % number for this tournament.', v_method using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.registrations
     where tournament_id = p_tournament_id
       and phone_digits = v_phone_digits
       and status not in ('cancelled', 'rejected')
  ) then
    raise exception 'This phone number already has an active entry for this tournament.' using errcode = '23505';
  end if;
  if exists (
    select 1 from public.registrations
     where tournament_id = p_tournament_id
       and lower(btrim(game_id)) = lower(btrim(p_game_id))
       and status not in ('cancelled', 'rejected')
  ) then
    raise exception 'This Game ID already has an active entry for this tournament.' using errcode = '23505';
  end if;
  if exists (
    select 1 from public.registration_payments
     where payment_method = v_method and upper(btrim(transaction_id)) = v_trx
  ) then
    raise exception 'This Transaction ID was already submitted.' using errcode = '23505';
  end if;

  v_code := 'TRP-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.registrations (
    registration_code, tournament_id, user_id, team_name, captain_name, phone, email,
    team_members, game_id, payment_method, payment_number, transaction_id, screenshot_path,
    amount, status, payment_status, is_guest, player_details, area_id, organizer_id, phone_digits
  ) values (
    v_code, p_tournament_id, null, btrim(p_team_name), btrim(p_player_name), btrim(p_phone), '',
    coalesce(btrim(p_player_details), ''), btrim(p_game_id), v_method, v_payment_number, v_trx,
    p_screenshot_path, v_tournament.entry_fee, 'pending', 'pending', true,
    coalesce(btrim(p_player_details), ''), v_tournament.area_id, v_organizer.id, v_phone_digits
  ) returning * into v_row;

  insert into public.registration_payments (
    registration_id, tournament_id, organizer_id, attempt, payment_method, payment_number,
    transaction_id, screenshot_path, amount, status
  ) values (
    v_row.id, p_tournament_id, v_organizer.id, 1, v_method, v_payment_number,
    v_trx, p_screenshot_path, v_tournament.entry_fee, 'pending'
  );

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'registration.guest_created', null, 'guest', v_row.id,
    jsonb_build_object(
      'id', v_row.id, 'code', v_code, 'tournamentId', p_tournament_id,
      'organizerId', v_organizer.id, 'amount', v_tournament.entry_fee,
      'paymentMethod', v_method
    )
  );

  return public.registration_json(v_row);
exception
  when unique_violation then
    raise exception 'You already have an entry for this tournament, or this Transaction ID was already submitted.' using errcode = '23505';
end;
$$;

create or replace function public.lookup_registration(p_code text, p_phone text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_phone_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_row public.registrations;
  v_tournament public.tournaments;
  v_area public.areas;
  v_organizer public.organizers;
begin
  if v_code = '' or v_phone_digits = '' then
    raise exception 'Enter both your Registration ID and phone number.' using errcode = '22023';
  end if;

  select * into v_row
    from public.registrations
   where upper(btrim(registration_code)) = v_code
     and phone_digits = v_phone_digits;
  if not found then
    raise exception 'No registration matches that ID and phone number.' using errcode = '22023';
  end if;

  select * into v_tournament from public.tournaments where id = v_row.tournament_id;
  select * into v_area from public.areas where id = v_row.area_id;
  select * into v_organizer from public.organizers where id = v_row.organizer_id;

  return public.registration_json(v_row) || jsonb_build_object(
    'tournamentName', coalesce(v_tournament.name, ''),
    'areaName', coalesce(v_area.name, ''),
    'organizerName', coalesce(v_organizer.name, '')
  );
end;
$$;

create or replace function public.resubmit_guest_payment(
  p_code text,
  p_phone text,
  p_payment_method text,
  p_transaction_id text,
  p_screenshot_path text
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_phone_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_method text := btrim(coalesce(p_payment_method, ''));
  v_trx text := upper(btrim(coalesce(p_transaction_id, '')));
  v_row public.registrations;
  v_organizer public.organizers;
  v_payment_number text;
  v_attempt integer := 1;
begin
  if v_code = '' or v_phone_digits = '' then
    raise exception 'Enter both your Registration ID and phone number.' using errcode = '22023';
  end if;

  select * into v_row
    from public.registrations
   where upper(btrim(registration_code)) = v_code
     and phone_digits = v_phone_digits
     for update;
  if not found then
    raise exception 'No registration matches that ID and phone number.' using errcode = '22023';
  end if;
  if v_row.payment_status <> 'failed' then
    raise exception 'Only a rejected payment can be resubmitted.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.registration_payments
     where registration_id = v_row.id and status = 'pending'
  ) then
    raise exception 'A payment for this registration is already awaiting review.' using errcode = 'P0001';
  end if;
  if v_method not in ('bKash', 'Nagad', 'Rocket', 'Bank Transfer') then
    raise exception 'Choose a supported payment method.' using errcode = '22023';
  end if;
  if length(v_trx) < 4 then
    raise exception 'Enter a valid Transaction ID.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_screenshot_path, '')), '') is null
     or p_screenshot_path !~ '^guests/[a-f0-9]{32}/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.[a-z0-9]{3,5}$'
     or split_part(p_screenshot_path, '/', 3) <> v_row.tournament_id::text then
    raise exception 'Upload a new payment screenshot for this tournament.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.registration_payments
     where payment_method = v_method and upper(btrim(transaction_id)) = v_trx
  ) then
    raise exception 'This Transaction ID was already submitted.' using errcode = '23505';
  end if;

  select * into v_organizer from public.organizers where id = v_row.organizer_id;
  v_payment_number := public.organizer_payment_number(v_organizer.id, v_method);
  if v_payment_number is null then
    raise exception 'The organizer has not configured a % number for this tournament.', v_method using errcode = 'P0001';
  end if;

  select coalesce(max(attempt), 0) + 1 into v_attempt
    from public.registration_payments
   where registration_id = v_row.id;

  insert into public.registration_payments (
    registration_id, tournament_id, organizer_id, attempt, payment_method, payment_number,
    transaction_id, screenshot_path, amount, status
  ) values (
    v_row.id, v_row.tournament_id, v_organizer.id, v_attempt, v_method, v_payment_number,
    v_trx, p_screenshot_path, v_row.amount, 'pending'
  );

  update public.registrations
     set payment_method = v_method,
         payment_number = v_payment_number,
         transaction_id = v_trx,
         screenshot_path = p_screenshot_path,
         payment_status = 'pending',
         status = 'pending',
         rejection_reason = null,
         reviewed_at = null,
         version = version + 1,
         updated_at = now()
   where id = v_row.id
  returning * into v_row;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'registration.guest_payment_resubmitted', null, 'guest', v_row.id,
    jsonb_build_object('id', v_row.id, 'attempt', v_attempt, 'version', v_row.version)
  );

  return public.registration_json(v_row);
exception
  when unique_violation then
    raise exception 'This Transaction ID was already submitted.' using errcode = '23505';
end;
$$;

revoke all on function public.create_guest_registration(uuid, text, text, text, text, text, text, text, text) from public;
revoke all on function public.lookup_registration(text, text) from public;
revoke all on function public.resubmit_guest_payment(text, text, text, text, text) from public;
grant execute on function public.create_guest_registration(uuid, text, text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.lookup_registration(text, text) to anon, authenticated;
grant execute on function public.resubmit_guest_payment(text, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Scoped payment review: verify + confirm in one authorised action
-- ---------------------------------------------------------------------------

create or replace function public.verify_and_confirm_payment(
  p_registration_id uuid,
  p_expected_version integer,
  p_note text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users;
  v_row public.registrations;
  v_payment public.registration_payments;
  v_tournament public.tournaments;
  v_confirmed integer := 0;
begin
  select * into v_row from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception 'Registration not found.' using errcode = '22023';
  end if;

  v_actor := public.require_scoped_registration_manager(v_row.tournament_id);
  if v_row.version <> p_expected_version then
    raise exception 'This registration changed while you were reviewing it. Refresh and try again.' using errcode = '40001';
  end if;
  if v_row.payment_status <> 'pending' then
    raise exception 'Only a pending payment can be verified.' using errcode = 'P0001';
  end if;

  select * into v_payment
    from public.registration_payments
   where registration_id = p_registration_id and status = 'pending'
   order by attempt desc
   limit 1
   for update;
  if not found then
    raise exception 'No pending payment proof was found for this registration.' using errcode = 'P0001';
  end if;

  select * into v_tournament from public.tournaments where id = v_row.tournament_id;
  if v_tournament.max_participants > 0 then
    select count(*)::integer into v_confirmed
      from public.registrations
     where tournament_id = v_row.tournament_id
       and status = 'confirmed'
       and id <> v_row.id;
    if v_confirmed >= v_tournament.max_participants then
      raise exception 'All tournament slots are already confirmed.' using errcode = 'P0001';
    end if;
  end if;

  update public.registration_payments
     set status = 'approved',
         review_note = nullif(btrim(coalesce(p_note, '')), ''),
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         updated_at = now()
   where id = v_payment.id;

  update public.registrations
     set payment_status = 'paid',
         status = 'confirmed',
         payment_verified_at = now(),
         payment_verified_by = auth.uid(),
         reviewed_at = now(),
         reviewed_by = auth.uid(),
         rejection_reason = null,
         version = version + 1,
         updated_at = now()
   where id = p_registration_id
  returning * into v_row;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'registration.payment_approved', auth.uid(), coalesce(lower(v_actor.email), ''), v_row.user_id,
    jsonb_build_object(
      'id', v_row.id, 'code', v_row.registration_code, 'paymentId', v_payment.id,
      'transactionId', v_payment.transaction_id, 'amount', v_row.amount,
      'version', v_row.version
    )
  );

  return public.registration_json(v_row);
end;
$$;

create or replace function public.reject_payment(
  p_registration_id uuid,
  p_expected_version integer,
  p_reason text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users;
  v_row public.registrations;
  v_payment public.registration_payments;
begin
  select * into v_row from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception 'Registration not found.' using errcode = '22023';
  end if;

  v_actor := public.require_scoped_registration_manager(v_row.tournament_id);
  if v_row.version <> p_expected_version then
    raise exception 'This registration changed while you were reviewing it. Refresh and try again.' using errcode = '40001';
  end if;
  if v_row.payment_status <> 'pending' then
    raise exception 'Only a pending payment can be rejected.' using errcode = 'P0001';
  end if;

  select * into v_payment
    from public.registration_payments
   where registration_id = p_registration_id and status = 'pending'
   order by attempt desc
   limit 1
   for update;
  if not found then
    raise exception 'No pending payment proof was found for this registration.' using errcode = 'P0001';
  end if;

  update public.registration_payments
     set status = 'rejected',
         review_note = nullif(btrim(coalesce(p_reason, '')), ''),
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         updated_at = now()
   where id = v_payment.id;

  update public.registrations
     set payment_status = 'failed',
         status = 'pending',
         rejection_reason = nullif(btrim(coalesce(p_reason, '')), ''),
         reviewed_at = now(),
         reviewed_by = auth.uid(),
         version = version + 1,
         updated_at = now()
   where id = p_registration_id
  returning * into v_row;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'registration.payment_rejected', auth.uid(), coalesce(lower(v_actor.email), ''), v_row.user_id,
    jsonb_build_object(
      'id', v_row.id, 'code', v_row.registration_code, 'paymentId', v_payment.id,
      'version', v_row.version
    )
  );

  return public.registration_json(v_row);
end;
$$;

create or replace function public.reject_registration_scoped(
  p_registration_id uuid,
  p_expected_version integer,
  p_reason text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users;
  v_row public.registrations;
begin
  select * into v_row from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception 'Registration not found.' using errcode = '22023';
  end if;

  v_actor := public.require_scoped_registration_manager(v_row.tournament_id);
  if v_row.version <> p_expected_version then
    raise exception 'This registration changed while you were reviewing it. Refresh and try again.' using errcode = '40001';
  end if;
  if v_row.status not in ('pending', 'confirmed') then
    raise exception 'This registration is already closed.' using errcode = 'P0001';
  end if;

  update public.registrations
     set status = 'rejected',
         rejection_reason = nullif(btrim(coalesce(p_reason, '')), ''),
         reviewed_at = now(),
         reviewed_by = auth.uid(),
         version = version + 1,
         updated_at = now()
   where id = p_registration_id
  returning * into v_row;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'registration.rejected', auth.uid(), coalesce(lower(v_actor.email), ''), v_row.user_id,
    jsonb_build_object('id', v_row.id, 'code', v_row.registration_code, 'version', v_row.version)
  );

  return public.registration_json(v_row);
end;
$$;

revoke all on function public.verify_and_confirm_payment(uuid, integer, text) from public;
revoke all on function public.reject_payment(uuid, integer, text) from public;
revoke all on function public.reject_registration_scoped(uuid, integer, text) from public;
grant execute on function public.verify_and_confirm_payment(uuid, integer, text) to authenticated;
grant execute on function public.reject_payment(uuid, integer, text) to authenticated;
grant execute on function public.reject_registration_scoped(uuid, integer, text) to authenticated;

-- Legacy two-step/unscoped lifecycle RPCs are no longer callable by clients.
revoke all on function public.create_registration(uuid, text, text, text, text, text, text, text, text, text, numeric, text) from public, anon, authenticated;
revoke all on function public.resubmit_registration_payment(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.verify_registration_payment(uuid, integer, text) from public, anon, authenticated;
revoke all on function public.fail_registration_payment(uuid, integer, text) from public, anon, authenticated;
revoke all on function public.approve_registration(uuid, integer) from public, anon, authenticated;
revoke all on function public.reject_registration(uuid, integer, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Area / organizer administration
-- ---------------------------------------------------------------------------

create or replace function public.create_area(
  p_name text,
  p_description text default '',
  p_city text default '',
  p_is_active boolean default true
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_super_admin();
  v_name text := btrim(coalesce(p_name, ''));
  v_slug text := lower(regexp_replace(v_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || to_char(now(), 'YYYYMMDDHH24MISS');
  v_row public.areas;
begin
  if length(v_name) < 2 then
    raise exception 'Enter a valid area name.' using errcode = '22023';
  end if;

  insert into public.areas (name, slug, description, city, is_active)
  values (v_name, v_slug, btrim(coalesce(p_description, '')), btrim(coalesce(p_city, '')), coalesce(p_is_active, true))
  returning * into v_row;

  insert into public.audit_logs (action, actor_uid, actor_email, metadata)
  values ('area.created', auth.uid(), lower(v_actor.email), jsonb_build_object('id', v_row.id, 'name', v_row.name));

  return to_jsonb(v_row);
end;
$$;

create or replace function public.update_area(
  p_area_id uuid,
  p_name text,
  p_description text default '',
  p_city text default '',
  p_is_active boolean default true
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_super_admin();
  v_name text := btrim(coalesce(p_name, ''));
  v_row public.areas;
begin
  if length(v_name) < 2 then
    raise exception 'Enter a valid area name.' using errcode = '22023';
  end if;

  update public.areas
     set name = v_name,
         description = btrim(coalesce(p_description, '')),
         city = btrim(coalesce(p_city, '')),
         is_active = coalesce(p_is_active, true),
         updated_at = now()
   where id = p_area_id
  returning * into v_row;
  if not found then
    raise exception 'Area not found.' using errcode = '22023';
  end if;

  insert into public.audit_logs (action, actor_uid, actor_email, metadata)
  values ('area.updated', auth.uid(), lower(v_actor.email), jsonb_build_object('id', v_row.id, 'name', v_row.name));

  return to_jsonb(v_row);
end;
$$;

create or replace function public.delete_area(p_area_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_super_admin();
  v_row public.areas;
  v_count integer := 0;
begin
  select * into v_row from public.areas where id = p_area_id;
  if not found then
    raise exception 'Area not found.' using errcode = '22023';
  end if;
  select count(*) into v_count from public.tournaments where area_id = p_area_id;
  if v_count > 0 then
    raise exception 'Reassign the % tournament(s) in this area before deleting it.', v_count using errcode = 'P0001';
  end if;
  select count(*) into v_count from public.organizers where area_id = p_area_id;
  if v_count > 0 then
    raise exception 'Move the % organizer(s) in this area before deleting it.', v_count using errcode = 'P0001';
  end if;

  delete from public.areas where id = p_area_id;

  insert into public.audit_logs (action, actor_uid, actor_email, metadata)
  values ('area.deleted', auth.uid(), lower(v_actor.email), jsonb_build_object('id', v_row.id, 'name', v_row.name));

  return to_jsonb(v_row);
end;
$$;

create or replace function public.organizer_json(p_row public.organizers)
returns jsonb
language sql stable set search_path = public
as $$
  select to_jsonb(p_row) || jsonb_build_object(
    'areaName', coalesce((select name from public.areas where id = p_row.area_id), ''),
    'linkedUserId', (select uid from public.users where organizer_id = p_row.id limit 1)
  );
$$;

create or replace function public.create_organizer(
  p_area_id uuid,
  p_name text,
  p_phone text default '',
  p_email text default '',
  p_bkash_number text default '',
  p_nagad_number text default '',
  p_rocket_number text default '',
  p_bank_details text default '',
  p_gateway_provider text default 'none',
  p_gateway_mode text default 'disabled',
  p_gateway_store_id text default '',
  p_gateway_secret_ref text default '',
  p_payment_editable boolean default false,
  p_link_email text default ''
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_super_admin();
  v_name text := btrim(coalesce(p_name, ''));
  v_provider text := coalesce(nullif(btrim(coalesce(p_gateway_provider, '')), ''), 'none');
  v_mode text := coalesce(nullif(btrim(coalesce(p_gateway_mode, '')), ''), 'disabled');
  v_link_email text := lower(trim(coalesce(p_link_email, '')));
  v_link_user_id uuid;
  v_row public.organizers;
begin
  if length(v_name) < 2 then
    raise exception 'Enter a valid organizer name.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.areas where id = p_area_id and is_active) then
    raise exception 'Choose an active area.' using errcode = '22023';
  end if;
  if not public.valid_phone_value(p_phone)
     or not public.valid_phone_value(p_bkash_number)
     or not public.valid_phone_value(p_nagad_number)
     or not public.valid_phone_value(p_rocket_number) then
    raise exception 'Enter valid phone and payment numbers.' using errcode = '22023';
  end if;
  if v_provider not in ('none', 'sslcommerz', 'bkash', 'nagad', 'rocket', 'other')
     or v_mode not in ('disabled', 'sandbox', 'live') then
    raise exception 'Choose a valid gateway configuration.' using errcode = '22023';
  end if;
  if v_link_email <> '' then
    if v_link_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      raise exception 'Enter a valid organizer login email.' using errcode = '22023';
    end if;
    select uid into v_link_user_id from public.users where lower(coalesce(email, '')) = v_link_email limit 1;
  end if;

  insert into public.organizers (
    area_id, name, phone, email, bkash_number, nagad_number, rocket_number, bank_details,
    gateway_provider, gateway_mode, gateway_store_id, gateway_secret_ref,
    payment_editable, is_active, created_by
  ) values (
    p_area_id, v_name, btrim(coalesce(p_phone, '')), lower(trim(coalesce(p_email, ''))),
    btrim(coalesce(p_bkash_number, '')), btrim(coalesce(p_nagad_number, '')),
    btrim(coalesce(p_rocket_number, '')), btrim(coalesce(p_bank_details, '')),
    v_provider, v_mode, btrim(coalesce(p_gateway_store_id, '')),
    btrim(coalesce(p_gateway_secret_ref, '')), coalesce(p_payment_editable, false), true, auth.uid()
  ) returning * into v_row;

  if v_link_user_id is not null then
    if exists (select 1 from public.users where uid = v_link_user_id and organizer_id is not null) then
      raise exception 'That account is already linked to another organizer.' using errcode = '23505';
    end if;
    update public.users
       set organizer_id = v_row.id, account_type = 'staff', updated_at = now()
     where uid = v_link_user_id;
  end if;

  insert into public.audit_logs (action, actor_uid, actor_email, metadata)
  values ('organizer.created', auth.uid(), lower(v_actor.email), jsonb_build_object('id', v_row.id, 'name', v_row.name));

  return public.organizer_json(v_row);
end;
$$;

create or replace function public.update_organizer(
  p_organizer_id uuid,
  p_area_id uuid,
  p_name text,
  p_phone text default '',
  p_email text default '',
  p_bkash_number text default '',
  p_nagad_number text default '',
  p_rocket_number text default '',
  p_bank_details text default '',
  p_gateway_provider text default 'none',
  p_gateway_mode text default 'disabled',
  p_gateway_store_id text default '',
  p_gateway_secret_ref text default '',
  p_payment_editable boolean default false,
  p_is_active boolean default true,
  p_link_email text default ''
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_super_admin();
  v_name text := btrim(coalesce(p_name, ''));
  v_provider text := coalesce(nullif(btrim(coalesce(p_gateway_provider, '')), ''), 'none');
  v_mode text := coalesce(nullif(btrim(coalesce(p_gateway_mode, '')), ''), 'disabled');
  v_link_email text := lower(trim(coalesce(p_link_email, '')));
  v_link_user_id uuid;
  v_row public.organizers;
begin
  if length(v_name) < 2 then
    raise exception 'Enter a valid organizer name.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.areas where id = p_area_id and is_active) then
    raise exception 'Choose an active area.' using errcode = '22023';
  end if;
  if not public.valid_phone_value(p_phone)
     or not public.valid_phone_value(p_bkash_number)
     or not public.valid_phone_value(p_nagad_number)
     or not public.valid_phone_value(p_rocket_number) then
    raise exception 'Enter valid phone and payment numbers.' using errcode = '22023';
  end if;
  if v_provider not in ('none', 'sslcommerz', 'bkash', 'nagad', 'rocket', 'other')
     or v_mode not in ('disabled', 'sandbox', 'live') then
    raise exception 'Choose a valid gateway configuration.' using errcode = '22023';
  end if;

  update public.organizers
     set area_id = p_area_id,
         name = v_name,
         phone = btrim(coalesce(p_phone, '')),
         email = lower(trim(coalesce(p_email, ''))),
         bkash_number = btrim(coalesce(p_bkash_number, '')),
         nagad_number = btrim(coalesce(p_nagad_number, '')),
         rocket_number = btrim(coalesce(p_rocket_number, '')),
         bank_details = btrim(coalesce(p_bank_details, '')),
         gateway_provider = v_provider,
         gateway_mode = v_mode,
         gateway_store_id = btrim(coalesce(p_gateway_store_id, '')),
         gateway_secret_ref = btrim(coalesce(p_gateway_secret_ref, '')),
         payment_editable = coalesce(p_payment_editable, false),
         is_active = coalesce(p_is_active, true),
         updated_at = now()
   where id = p_organizer_id
  returning * into v_row;
  if not found then
    raise exception 'Organizer not found.' using errcode = '22023';
  end if;

  if v_link_email <> '' then
    if v_link_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      raise exception 'Enter a valid organizer login email.' using errcode = '22023';
    end if;
    select uid into v_link_user_id from public.users where lower(coalesce(email, '')) = v_link_email limit 1;
    if v_link_user_id is not null then
      if exists (
        select 1 from public.users
         where uid = v_link_user_id and organizer_id is not null and organizer_id <> v_row.id
      ) then
        raise exception 'That account is already linked to another organizer.' using errcode = '23505';
      end if;
      update public.users
         set organizer_id = v_row.id, account_type = 'staff', updated_at = now()
       where uid = v_link_user_id;
    end if;
  end if;

  insert into public.audit_logs (action, actor_uid, actor_email, metadata)
  values ('organizer.updated', auth.uid(), lower(v_actor.email), jsonb_build_object('id', v_row.id, 'name', v_row.name));

  return public.organizer_json(v_row);
end;
$$;

create or replace function public.delete_organizer(p_organizer_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_super_admin();
  v_row public.organizers;
  v_count integer := 0;
begin
  select * into v_row from public.organizers where id = p_organizer_id;
  if not found then
    raise exception 'Organizer not found.' using errcode = '22023';
  end if;
  select count(*) into v_count from public.tournaments where organizer_id = p_organizer_id;
  if v_count > 0 then
    raise exception 'Reassign the % tournament(s) for this organizer before deleting it.', v_count using errcode = 'P0001';
  end if;

  update public.users set organizer_id = null where organizer_id = p_organizer_id;
  delete from public.organizers where id = p_organizer_id;

  insert into public.audit_logs (action, actor_uid, actor_email, metadata)
  values ('organizer.deleted', auth.uid(), lower(v_actor.email), jsonb_build_object('id', v_row.id, 'name', v_row.name));

  return public.organizer_json(v_row);
end;
$$;

create or replace function public.assign_tournament_organizer(
  p_tournament_id uuid,
  p_area_id uuid,
  p_organizer_id uuid
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_super_admin();
  v_tournament public.tournaments;
  v_organizer public.organizers;
begin
  select * into v_tournament from public.tournaments where id = p_tournament_id;
  if not found then
    raise exception 'Tournament not found.' using errcode = '22023';
  end if;
  select * into v_organizer from public.organizers where id = p_organizer_id and is_active;
  if not found then
    raise exception 'Choose an active organizer.' using errcode = '22023';
  end if;
  if v_organizer.area_id <> p_area_id then
    raise exception 'The selected organizer does not belong to the selected area.' using errcode = '22023';
  end if;

  update public.tournaments
     set area_id = p_area_id, organizer_id = p_organizer_id, updated_at = now()
   where id = p_tournament_id;

  update public.registrations
     set area_id = p_area_id, organizer_id = p_organizer_id, updated_at = now()
   where tournament_id = p_tournament_id;

  insert into public.audit_logs (action, actor_uid, actor_email, metadata)
  values (
    'tournament.organizer_assigned', auth.uid(), lower(v_actor.email),
    jsonb_build_object('tournamentId', p_tournament_id, 'areaId', p_area_id, 'organizerId', p_organizer_id)
  );

  return jsonb_build_object(
    'tournamentId', p_tournament_id,
    'areaId', p_area_id,
    'organizerId', p_organizer_id,
    'organizerName', v_organizer.name
  );
end;
$$;

create or replace function public.update_organizer_payment_info(
  p_organizer_id uuid,
  p_bkash_number text default '',
  p_nagad_number text default '',
  p_rocket_number text default '',
  p_bank_details text default '',
  p_gateway_provider text default null,
  p_gateway_mode text default null,
  p_gateway_store_id text default null,
  p_gateway_secret_ref text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users;
  v_row public.organizers;
begin
  select * into v_actor from public.users where uid = auth.uid();
  if not found or v_actor.status <> 'active' then
    raise exception 'Your account is not active.' using errcode = '42501';
  end if;

  select * into v_row from public.organizers where id = p_organizer_id for update;
  if not found then
    raise exception 'Organizer not found.' using errcode = '22023';
  end if;

  if not public.is_super_admin() then
    if v_actor.organizer_id is distinct from v_row.id or not v_row.payment_editable then
      raise exception 'The Super Admin has not authorised you to edit these payment details.' using errcode = '42501';
    end if;
  end if;

  if not public.valid_phone_value(p_bkash_number)
     or not public.valid_phone_value(p_nagad_number)
     or not public.valid_phone_value(p_rocket_number) then
    raise exception 'Enter valid payment numbers.' using errcode = '22023';
  end if;

  update public.organizers
     set bkash_number = btrim(coalesce(p_bkash_number, '')),
         nagad_number = btrim(coalesce(p_nagad_number, '')),
         rocket_number = btrim(coalesce(p_rocket_number, '')),
         bank_details = btrim(coalesce(p_bank_details, '')),
         gateway_provider = case
           when public.is_super_admin() and p_gateway_provider is not null
             then btrim(p_gateway_provider)
           else gateway_provider
         end,
         gateway_mode = case
           when public.is_super_admin() and p_gateway_mode is not null
             then btrim(p_gateway_mode)
           else gateway_mode
         end,
         gateway_store_id = case
           when public.is_super_admin() and p_gateway_store_id is not null
             then btrim(p_gateway_store_id)
           else gateway_store_id
         end,
         gateway_secret_ref = case
           when public.is_super_admin() and p_gateway_secret_ref is not null
             then btrim(p_gateway_secret_ref)
           else gateway_secret_ref
         end,
         updated_at = now()
   where id = p_organizer_id
  returning * into v_row;

  insert into public.audit_logs (action, actor_uid, actor_email, metadata)
  values (
    'organizer.payment_updated', auth.uid(), coalesce(lower(v_actor.email), ''),
    jsonb_build_object('id', v_row.id, 'name', v_row.name, 'bySuperAdmin', public.is_super_admin())
  );

  return public.organizer_json(v_row);
end;
$$;

revoke all on function public.create_area(text, text, text, boolean) from public;
revoke all on function public.update_area(uuid, text, text, text, boolean) from public;
revoke all on function public.delete_area(uuid) from public;
revoke all on function public.organizer_json(public.organizers) from public;
revoke all on function public.create_organizer(uuid, text, text, text, text, text, text, text, text, text, text, text, boolean, text) from public;
revoke all on function public.update_organizer(uuid, uuid, text, text, text, text, text, text, text, text, text, text, text, boolean, boolean, text) from public;
revoke all on function public.delete_organizer(uuid) from public;
revoke all on function public.assign_tournament_organizer(uuid, uuid, uuid) from public;
revoke all on function public.update_organizer_payment_info(uuid, text, text, text, text, text, text, text, text) from public;

grant execute on function public.create_area(text, text, text, boolean) to authenticated;
grant execute on function public.update_area(uuid, text, text, text, boolean) to authenticated;
grant execute on function public.delete_area(uuid) to authenticated;
grant execute on function public.create_organizer(uuid, text, text, text, text, text, text, text, text, text, text, text, boolean, text) to authenticated;
grant execute on function public.update_organizer(uuid, uuid, text, text, text, text, text, text, text, text, text, text, text, boolean, boolean, text) to authenticated;
grant execute on function public.delete_organizer(uuid) to authenticated;
grant execute on function public.assign_tournament_organizer(uuid, uuid, uuid) to authenticated;
grant execute on function public.update_organizer_payment_info(uuid, text, text, text, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Scoped statistics and revenue reports
-- ---------------------------------------------------------------------------

create or replace function public.get_registration_stats()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_registration_viewer();
  v_total integer := 0;
  v_pending integer := 0;
  v_confirmed integer := 0;
  v_rejected integer := 0;
  v_cancelled integer := 0;
  v_payment_pending integer := 0;
  v_payment_paid integer := 0;
  v_payment_failed integer := 0;
  v_verified_revenue numeric := 0;
  v_confirmed_revenue numeric := 0;
  v_by_tournament jsonb := '[]'::jsonb;
begin
  select
    count(*)::integer,
    count(*) filter (where r.status = 'pending')::integer,
    count(*) filter (where r.status = 'confirmed')::integer,
    count(*) filter (where r.status = 'rejected')::integer,
    count(*) filter (where r.status = 'cancelled')::integer,
    count(*) filter (where r.payment_status = 'pending')::integer,
    count(*) filter (where r.payment_status = 'paid')::integer,
    count(*) filter (where r.payment_status = 'failed')::integer,
    coalesce(sum(r.amount) filter (where r.payment_status = 'paid'), 0),
    coalesce(sum(r.amount) filter (where r.payment_status = 'paid' and r.status = 'confirmed'), 0)
  into v_total, v_pending, v_confirmed, v_rejected, v_cancelled,
       v_payment_pending, v_payment_paid, v_payment_failed,
       v_verified_revenue, v_confirmed_revenue
  from public.registrations r
  join public.tournaments t on t.id = r.tournament_id
  where public.tournament_is_assigned(t.id);

  with per_tournament as (
    select
      t.id,
      t.name,
      count(r.id)::integer as registrations,
      count(r.id) filter (where r.status = 'confirmed')::integer as confirmed,
      coalesce(sum(r.amount) filter (where r.payment_status = 'paid'), 0) as revenue
    from public.tournaments t
    left join public.registrations r on r.tournament_id = t.id
    where public.tournament_is_assigned(t.id)
    group by t.id, t.name
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'tournamentId', id,
        'tournamentName', name,
        'registrations', registrations,
        'confirmed', confirmed,
        'revenue', revenue
      ) order by name
    ),
    '[]'::jsonb
  )
  into v_by_tournament
  from per_tournament;

  return jsonb_build_object(
    'total', v_total,
    'pending', v_pending,
    'confirmed', v_confirmed,
    'rejected', v_rejected,
    'cancelled', v_cancelled,
    'paymentPending', v_payment_pending,
    'paymentPaid', v_payment_paid,
    'paymentFailed', v_payment_failed,
    'verifiedRevenue', v_verified_revenue,
    'confirmedRevenue', v_confirmed_revenue,
    'byTournament', v_by_tournament
  );
end;
$$;

create or replace function public.get_revenue_report(
  p_area_id uuid default null,
  p_tournament_id uuid default null
)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_registration_viewer();
  v_result jsonb;
begin
  with approved as (
    select
      p.id as payment_id,
      p.amount,
      t.id as tournament_id,
      t.name as tournament_name,
      t.area_id,
      coalesce(a.name, 'Unassigned area') as area_name
    from public.registration_payments p
    join public.tournaments t on t.id = p.tournament_id
    left join public.areas a on a.id = t.area_id
    where p.status = 'approved'
      and public.tournament_is_assigned(t.id)
      and (p_area_id is null or t.area_id = p_area_id)
      and (p_tournament_id is null or t.id = p_tournament_id)
  ),
  totals as (
    select count(*)::integer as payments, coalesce(sum(amount), 0) as revenue from approved
  ),
  area_rows as (
    select area_id, area_name, count(*)::integer as payments, coalesce(sum(amount), 0) as revenue
      from approved group by area_id, area_name
  ),
  tournament_rows as (
    select tournament_id, tournament_name, count(*)::integer as payments, coalesce(sum(amount), 0) as revenue
      from approved group by tournament_id, tournament_name
  )
  select jsonb_build_object(
    'approvedPayments', (select payments from totals),
    'approvedRevenue', (select revenue from totals),
    'byArea', coalesce((
      select jsonb_agg(jsonb_build_object(
        'areaId', area_id, 'areaName', area_name,
        'payments', payments, 'revenue', revenue
      ) order by area_name)
      from area_rows
    ), '[]'::jsonb),
    'byTournament', coalesce((
      select jsonb_agg(jsonb_build_object(
        'tournamentId', tournament_id, 'tournamentName', tournament_name,
        'payments', payments, 'revenue', revenue
      ) order by tournament_name)
      from tournament_rows
    ), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_registration_stats() from public;
revoke all on function public.get_revenue_report(uuid, uuid) from public;
grant execute on function public.get_registration_stats() to authenticated;
grant execute on function public.get_revenue_report(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security: public reads safe data, staff reads scoped private data
-- ---------------------------------------------------------------------------

alter table public.areas enable row level security;
alter table public.organizers enable row level security;
alter table public.registration_payments enable row level security;

drop policy if exists areas_select on public.areas;
create policy areas_select on public.areas
  for select using (is_active or public.has_permission('areas.view'));

drop policy if exists organizers_select on public.organizers;
create policy organizers_select on public.organizers
  for select to authenticated
  using (
    public.has_permission('organizers.view')
    or id = public.current_organizer_id()
  );

drop policy if exists tournaments_select on public.tournaments;
create policy tournaments_select on public.tournaments
  for select using (
    visibility = 'public'
    or (public.has_permission('tournaments.view') and public.tournament_is_assigned(id))
  );

drop policy if exists registrations_select on public.registrations;
create policy registrations_select on public.registrations
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_permission('registrations.view')
    or public.tournament_is_assigned(tournament_id)
  );

drop policy if exists registration_payments_select on public.registration_payments;
create policy registration_payments_select on public.registration_payments
  for select to authenticated
  using (
    public.has_permission('payments.view')
    or public.tournament_is_assigned(tournament_id)
  );

revoke all on public.areas, public.organizers, public.registration_payments from anon, authenticated;
grant select on public.areas to anon, authenticated;
grant select on public.organizers to authenticated;
grant select on public.registration_payments to authenticated;

alter table public.registration_payments replica identity full;

-- ---------------------------------------------------------------------------
-- Private screenshot storage: guests may upload, only scoped staff may read
-- ---------------------------------------------------------------------------

drop policy if exists "Payment screenshots: owner or staff can read" on storage.objects;
create policy "Payment screenshots: owner or staff can read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'payment-screenshots'
    and (
      split_part(name, '/', 1) = auth.uid()::text
      or (
        public.has_permission('registrations.view')
        and (
          public.is_super_admin()
          or public.current_organizer_id() is null
          or (
            split_part(name, '/', 1) = 'guests'
            and split_part(name, '/', 3) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            and public.tournament_is_assigned(split_part(name, '/', 3)::uuid)
          )
        )
      )
    )
  );

drop policy if exists "Payment screenshots: guests can upload" on storage.objects;
create policy "Payment screenshots: guests can upload" on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'payment-screenshots'
    and split_part(name, '/', 1) = 'guests'
    and length(split_part(name, '/', 2)) = 32
    and split_part(name, '/', 3) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and split_part(name, '/', 4) ~ '^[0-9a-fA-F-]{36}\.[a-z0-9]{3,5}$'
  );

drop policy if exists "Payment screenshots: owner or manager can remove" on storage.objects;
create policy "Payment screenshots: owner or manager can remove" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'payment-screenshots'
    and (
      split_part(name, '/', 1) = auth.uid()::text
      or (
        public.has_permission('registrations.manage')
        and (
          public.is_super_admin()
          or public.current_organizer_id() is null
          or (
            split_part(name, '/', 1) = 'guests'
            and split_part(name, '/', 3) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            and public.tournament_is_assigned(split_part(name, '/', 3)::uuid)
          )
        )
      )
    )
  );

-- ---------------------------------------------------------------------------
-- Retire global payment numbers and add new tables to realtime
-- ---------------------------------------------------------------------------

delete from public.site_content
 where key in ('payment_bkash', 'payment_nagad', 'payment_rocket', 'payment_bank');

update public.site_content
   set label = 'Payment instructions',
       value = 'Send the exact entry fee to the number shown for your selected tournament. Copy the Transaction ID, upload a screenshot, and submit. Your entry is confirmed only after the organizer verifies the transaction.',
       updated_at = now()
 where key = 'payment_instructions';

do $$
declare
  v_table text;
begin
  foreach v_table in array array['areas', 'organizers', 'registrations', 'registration_payments'] loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end $$;
