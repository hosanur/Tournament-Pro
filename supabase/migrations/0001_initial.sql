-- Tournament Pro — initial Supabase schema, row-level security and privileged RPCs.
-- Run once in the Supabase SQL Editor (or with the Supabase CLI).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.users (
  uid uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  display_name text not null default 'Member',
  photo_url text,
  role text not null default 'public_viewer'
    check (role in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator', 'public_viewer')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  permission_overrides jsonb not null default '{}'::jsonb,
  tournament_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_login_at timestamptz,
  created_by uuid
);

create table if not exists public.tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text not null default '',
  location text not null default '',
  format text not null default '',
  start_date timestamptz not null default now(),
  end_date timestamptz not null default now(),
  status text not null default 'draft'
    check (status in ('draft', 'registration', 'ongoing', 'completed')),
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fixtures (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  title text not null,
  stage text not null default '',
  scheduled_at timestamptz not null default now(),
  venue text not null default '',
  status text not null default 'scheduled'
    check (status in ('scheduled', 'in_progress', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  fixture_id uuid references public.fixtures(id) on delete set null,
  title text not null default '',
  status text not null default 'scheduled'
    check (status in ('scheduled', 'live', 'completed', 'cancelled')),
  score_a integer,
  score_b integer,
  team_a text not null default '',
  team_b text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  role text not null
    check (role in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator')),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked', 'expired')),
  token uuid not null unique default gen_random_uuid(),
  tournament_ids text[] not null default '{}',
  invited_by uuid,
  invited_by_name text not null default 'An administrator',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_by uuid,
  accepted_at timestamptz,
  revoked_by uuid,
  revoked_at timestamptz
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  actor_uid uuid not null,
  actor_email text not null default '',
  target_uid uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists users_created_at_idx on public.users (created_at desc);
create index if not exists users_role_idx on public.users (role);
create index if not exists invitations_created_at_idx on public.invitations (created_at desc);
create index if not exists tournaments_created_at_idx on public.tournaments (created_at desc);
create index if not exists tournaments_visibility_idx on public.tournaments (visibility);
create index if not exists fixtures_scheduled_at_idx on public.fixtures (scheduled_at);
create index if not exists matches_updated_at_idx on public.matches (updated_at desc);
create index if not exists audit_logs_created_at_idx on public.audit_logs (created_at desc);

-- ---------------------------------------------------------------------------
-- Server-side permission helpers (SECURITY DEFINER avoids RLS recursion)
-- ---------------------------------------------------------------------------

create or replace function public.current_role()
returns text
language sql stable security definer set search_path = public
as $$
  select role from public.users where uid = auth.uid() limit 1;
$$;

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

  if v_overrides is not null then
    v_override := (v_overrides ->> p_permission)::boolean;
    if v_override is not null then
      return v_override;
    end if;
  end if;

  if v_role = 'super_admin' then
    return true;
  elsif v_role = 'tournament_admin' then
    return p_permission in (
      'admin.access', 'tournaments.view', 'tournaments.create', 'tournaments.update',
      'tournaments.delete', 'fixtures.view', 'fixtures.manage', 'matches.view',
      'matches.operate', 'users.view', 'invitations.view', 'settings.view'
    );
  elsif v_role = 'fixture_manager' then
    return p_permission in (
      'admin.access', 'tournaments.view', 'fixtures.view', 'fixtures.manage',
      'matches.view', 'settings.view'
    );
  elsif v_role = 'match_operator' then
    return p_permission in (
      'admin.access', 'tournaments.view', 'fixtures.view', 'matches.view', 'matches.operate'
    );
  elsif v_role = 'public_viewer' then
    return p_permission in ('tournaments.view', 'fixtures.view', 'matches.view');
  end if;

  return false;
end;
$$;

create or replace function public.tournament_is_public(p_tournament_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.tournaments
    where id = p_tournament_id and visibility = 'public'
  );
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
    'matches.operate', 'users.view', 'users.manage', 'invitations.view',
    'invitations.manage', 'settings.view', 'settings.manage', 'audit.view'
  )
  and jsonb_typeof(item.value) = 'boolean';
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.users enable row level security;
alter table public.tournaments enable row level security;
alter table public.fixtures enable row level security;
alter table public.matches enable row level security;
alter table public.invitations enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists users_select on public.users;
create policy users_select on public.users
  for select using (auth.uid() = uid or public.has_permission('users.view'));

drop policy if exists tournaments_select on public.tournaments;
create policy tournaments_select on public.tournaments
  for select using (visibility = 'public' or public.has_permission('tournaments.view'));

drop policy if exists tournaments_insert on public.tournaments;
create policy tournaments_insert on public.tournaments
  for insert with check (public.has_permission('tournaments.create'));

drop policy if exists tournaments_update on public.tournaments;
create policy tournaments_update on public.tournaments
  for update using (public.has_permission('tournaments.update'))
  with check (public.has_permission('tournaments.update'));

drop policy if exists tournaments_delete on public.tournaments;
create policy tournaments_delete on public.tournaments
  for delete using (public.has_permission('tournaments.delete'));

drop policy if exists fixtures_select on public.fixtures;
create policy fixtures_select on public.fixtures
  for select using (public.tournament_is_public(tournament_id) or public.has_permission('fixtures.view'));

drop policy if exists fixtures_insert on public.fixtures;
create policy fixtures_insert on public.fixtures
  for insert with check (public.has_permission('fixtures.manage'));

drop policy if exists fixtures_update on public.fixtures;
create policy fixtures_update on public.fixtures
  for update using (public.has_permission('fixtures.manage'))
  with check (public.has_permission('fixtures.manage'));

drop policy if exists fixtures_delete on public.fixtures;
create policy fixtures_delete on public.fixtures
  for delete using (public.has_permission('fixtures.manage'));

drop policy if exists matches_select on public.matches;
create policy matches_select on public.matches
  for select using (public.tournament_is_public(tournament_id) or public.has_permission('matches.view'));

drop policy if exists matches_insert on public.matches;
create policy matches_insert on public.matches
  for insert with check (public.has_permission('fixtures.manage'));

drop policy if exists matches_update on public.matches;
create policy matches_update on public.matches
  for update using (public.has_permission('matches.operate'))
  with check (public.has_permission('matches.operate'));

drop policy if exists matches_delete on public.matches;
create policy matches_delete on public.matches
  for delete using (public.has_permission('fixtures.manage'));

drop policy if exists invitations_select on public.invitations;
create policy invitations_select on public.invitations
  for select using (public.has_permission('invitations.view'));

drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
  for select using (public.has_permission('audit.view'));

-- Direct writes to profile/invitation/audit tables are intentionally not granted;
-- all writes happen through the SECURITY DEFINER RPCs below.

grant usage on schema public to anon, authenticated;
grant select on public.users, public.tournaments, public.fixtures, public.matches,
  public.invitations, public.audit_logs to anon, authenticated;
grant insert, update, delete on public.tournaments, public.fixtures, public.matches to authenticated;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

create or replace function public.ensure_user_profile()
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_name text := nullif(coalesce(auth.jwt() ->> 'display_name', auth.jwt() ->> 'name', ''), '');
  v_photo text := nullif(coalesce(auth.jwt() ->> 'avatar_url', auth.jwt() ->> 'picture', ''), '');
  v_row public.users;
begin
  if v_uid is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;

  select * into v_row from public.users where uid = v_uid;

  if not found then
    insert into public.users (
      uid, email, display_name, photo_url, role, status,
      permission_overrides, tournament_ids, created_at, updated_at, last_login_at
    ) values (
      v_uid, v_email, coalesce(v_name, split_part(v_email, '@', 1), 'Member'), v_photo,
      'public_viewer', 'active', '{}'::jsonb, '{}'::text[], now(), now(), now()
    ) returning * into v_row;
  else
    update public.users
       set last_login_at = now(),
           updated_at = now(),
           email = case when coalesce(email, '') = '' then v_email else email end,
           display_name = case when v_name is not null and display_name in ('', 'Member') then v_name else display_name end,
           photo_url = case when v_photo is not null then v_photo else photo_url end
     where uid = v_uid
    returning * into v_row;
  end if;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.update_own_profile(p_display_name text, p_photo_url text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := nullif(trim(coalesce(p_display_name, '')), '');
  v_photo text := nullif(trim(coalesce(p_photo_url, '')), '');
  v_row public.users;
begin
  if v_uid is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;

  update public.users
     set display_name = case when v_name is null then display_name else v_name end,
         photo_url = v_photo,
         updated_at = now()
   where uid = v_uid
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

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
  v_days integer := least(90, greatest(1, coalesce(p_expires_in_days, 7)));
  v_token uuid := gen_random_uuid();
  v_id uuid;
  v_expires_at timestamptz := now() + make_interval(days => least(90, greatest(1, coalesce(p_expires_in_days, 7))));
begin
  select * into v_actor from public.users where uid = v_uid;
  if not found or v_actor.status <> 'active' then
    raise exception 'Your account is not active.' using errcode = '42501';
  end if;
  if v_actor.role <> 'super_admin' then
    raise exception 'Only a super admin can perform this action.' using errcode = '42501';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if p_role not in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator') then
    raise exception 'Choose a valid staff role.' using errcode = '22023';
  end if;

  insert into public.invitations (
    email, role, status, token, tournament_ids, invited_by, invited_by_name, expires_at
  ) values (
    v_email, p_role, 'pending', v_token, coalesce(p_tournament_ids, '{}'::text[]),
    v_uid, coalesce(nullif(v_actor.display_name, ''), nullif(v_actor.email, ''), 'An administrator'),
    v_expires_at
  ) returning id into v_id;

  insert into public.audit_logs (action, actor_uid, actor_email, metadata)
  values (
    'invitation.created', v_uid, lower(v_actor.email),
    jsonb_build_object('email', v_email, 'role', p_role, 'expiresInDays', v_days)
  );

  return jsonb_build_object(
    'id', v_id, 'token', v_token::text, 'email', v_email,
    'role', p_role, 'expires_at', v_expires_at
  );
end;
$$;

create or replace function public.get_invitation_preview(p_token text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
  declare
    v_row public.invitations;
    v_status text;
  begin
    if p_token is null or p_token !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      raise exception 'Invalid invitation token.' using errcode = '22023';
    end if;

    select * into v_row from public.invitations where token = p_token::uuid;
    if v_row.id is null then
      raise exception 'This invitation link is invalid.' using errcode = '22004';
    end if;

    v_status := v_row.status;
    if v_status = 'pending' and v_row.expires_at < now() then
      v_status := 'expired';
    end if;

    return jsonb_build_object(
      'email', v_row.email,
      'role', v_row.role,
      'invited_by_name', coalesce(v_row.invited_by_name, 'An administrator'),
      'expires_at', v_row.expires_at,
      'status', v_status
    );
  end;
$$;

create or replace function public.accept_invitation(p_token text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor public.users;
  v_invite public.invitations;
  v_email text;
  v_role text;
  v_new_ids text[];
begin
  if v_uid is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;
  if p_token is null or p_token !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    raise exception 'Invalid invitation token.' using errcode = '22023';
  end if;

  select * into v_actor from public.users where uid = v_uid;
  if not found or v_actor.status <> 'active' then
    raise exception 'Your account profile is missing or suspended.' using errcode = '42501';
  end if;

  v_email := lower(coalesce(auth.jwt() ->> 'email', v_actor.email, ''));

  select * into v_invite from public.invitations where token = p_token::uuid for update;
  if v_invite.id is null then
    raise exception 'This invitation link is invalid.' using errcode = '22004';
  end if;
  if v_invite.status <> 'pending' then
    raise exception 'This invitation has already been used or revoked.' using errcode = 'P0001';
  end if;
  if lower(v_invite.email) <> v_email then
    raise exception 'Sign in with % to accept this invitation.', v_invite.email using errcode = '42501';
  end if;
  if v_invite.expires_at < now() then
    raise exception 'This invitation has expired. Ask for a new one.' using errcode = 'P0001';
  end if;

  v_role := v_invite.role;
  v_new_ids := array(
    select distinct unnest(coalesce(v_actor.tournament_ids, '{}'::text[]) || coalesce(v_invite.tournament_ids, '{}'::text[]))
  );

  update public.users
     set role = v_role, status = 'active', tournament_ids = v_new_ids, updated_at = now()
   where uid = v_uid;

  update public.invitations
     set status = 'accepted', accepted_by = v_uid, accepted_at = now()
   where id = v_invite.id;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'invitation.accepted', v_uid, v_email, v_uid,
    jsonb_build_object('role', v_role, 'invitationId', v_invite.id)
  );

  return jsonb_build_object('uid', v_uid, 'role', v_role, 'invitation_id', v_invite.id);
end;
$$;

create or replace function public.revoke_invitation(p_invitation_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users;
  v_invite public.invitations;
begin
  select * into v_actor from public.users where uid = auth.uid();
  if not found or v_actor.status <> 'active' or v_actor.role <> 'super_admin' then
    raise exception 'Only a super admin can perform this action.' using errcode = '42501';
  end if;

  select * into v_invite from public.invitations where id = p_invitation_id;
  if v_invite.id is null then
    raise exception 'Invitation not found.' using errcode = '22004';
  end if;
  if v_invite.status <> 'pending' then
    raise exception 'Only pending invitations can be revoked.' using errcode = 'P0001';
  end if;

  update public.invitations
     set status = 'revoked', revoked_by = auth.uid(), revoked_at = now()
   where id = p_invitation_id;

  insert into public.audit_logs (action, actor_uid, actor_email, metadata)
  values (
    'invitation.revoked', auth.uid(), lower(v_actor.email),
    jsonb_build_object('email', v_invite.email)
  );

  return jsonb_build_object('id', p_invitation_id);
end;
$$;

create or replace function public.update_user(
  p_uid uuid,
  p_role text,
  p_status text,
  p_permission_overrides jsonb,
  p_tournament_ids text[]
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users;
  v_target public.users;
  v_overrides jsonb;
  v_role text;
  v_status text;
  v_super_admin_count integer;
begin
  select * into v_actor from public.users where uid = auth.uid();
  if not found or v_actor.status <> 'active' or v_actor.role <> 'super_admin' then
    raise exception 'Only a super admin can perform this action.' using errcode = '42501';
  end if;

  if p_role is not null and p_role not in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator', 'public_viewer') then
    raise exception 'Invalid role.' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('active', 'suspended') then
    raise exception 'Invalid status.' using errcode = '22023';
  end if;

  select * into v_target from public.users where uid = p_uid;
  if v_target.uid is null then
    raise exception 'User not found.' using errcode = '22004';
  end if;

  if v_target.role = 'super_admin' and p_role is not null and p_role <> 'super_admin' then
    select count(*) into v_super_admin_count
      from public.users where role = 'super_admin' and status = 'active';
    if v_super_admin_count <= 1 then
      raise exception 'The platform must keep at least one active super admin.' using errcode = 'P0001';
    end if;
  end if;

  v_role := coalesce(p_role, v_target.role);
  v_status := coalesce(p_status, v_target.status);
  v_overrides := case
    when p_permission_overrides is null then v_target.permission_overrides
    else public.sanitize_overrides(p_permission_overrides)
  end;

  update public.users
     set role = v_role,
         status = v_status,
         permission_overrides = v_overrides,
         tournament_ids = coalesce(p_tournament_ids, v_target.tournament_ids),
         updated_at = now()
   where uid = p_uid;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'user.updated', auth.uid(), lower(v_actor.email), p_uid,
    jsonb_build_object(
      'role', p_role,
      'status', p_status,
      'overridesChanged', p_permission_overrides is not null
    )
  );

  return jsonb_build_object('uid', p_uid, 'role', v_role, 'status', v_status);
end;
$$;

create or replace function public.get_assignable_roles()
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
    jsonb_build_object('role', 'super_admin', 'label', 'Super Admin'),
    jsonb_build_object('role', 'tournament_admin', 'label', 'Tournament Admin'),
    jsonb_build_object('role', 'fixture_manager', 'label', 'Fixture Manager'),
    jsonb_build_object('role', 'match_operator', 'label', 'Match Operator')
  );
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
begin
  select * into v_actor from public.users where uid = auth.uid();
  if not found or v_actor.status <> 'active' or not public.has_permission('admin.access') then
    raise exception 'This action requires a staff role.' using errcode = '42501';
  end if;

  select count(*) into v_tournaments from public.tournaments;

  if v_actor.role = 'super_admin' then
    select count(*) into v_users from public.users;
    select count(*) into v_staff from public.users
      where role in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator');
    select count(*) into v_pending from public.invitations where status = 'pending';
  end if;

  return jsonb_build_object(
    'total_users', v_users,
    'staff_users', v_staff,
    'pending_invitations', v_pending,
    'tournaments', v_tournaments
  );
end;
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
    jsonb_build_object('permission', 'fixtures.view', 'label', 'View fixtures'),
    jsonb_build_object('permission', 'fixtures.manage', 'label', 'Manage fixtures'),
    jsonb_build_object('permission', 'matches.view', 'label', 'View matches'),
    jsonb_build_object('permission', 'matches.operate', 'label', 'Operate live matches'),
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

-- ---------------------------------------------------------------------------
-- Function permissions and realtime
-- ---------------------------------------------------------------------------

revoke all on function public.current_role() from public;
revoke all on function public.has_permission(text) from public;
revoke all on function public.tournament_is_public(uuid) from public;
revoke all on function public.sanitize_overrides(jsonb) from public;

grant execute on function public.current_role() to anon, authenticated;
grant execute on function public.has_permission(text) to anon, authenticated;
grant execute on function public.tournament_is_public(uuid) to anon, authenticated;
grant execute on function public.sanitize_overrides(jsonb) to authenticated;

revoke all on function public.ensure_user_profile() from public;
revoke all on function public.update_own_profile(text, text) from public;
revoke all on function public.create_invitation(text, text, text[], integer) from public;
revoke all on function public.accept_invitation(text) from public;
revoke all on function public.revoke_invitation(uuid) from public;
revoke all on function public.update_user(uuid, text, text, jsonb, text[]) from public;
revoke all on function public.get_assignable_roles() from public;
revoke all on function public.get_platform_stats() from public;
revoke all on function public.get_permission_catalog() from public;
revoke all on function public.get_invitation_preview(text) from public;

grant execute on function public.ensure_user_profile() to authenticated;
grant execute on function public.update_own_profile(text, text) to authenticated;
grant execute on function public.create_invitation(text, text, text[], integer) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.revoke_invitation(uuid) to authenticated;
grant execute on function public.update_user(uuid, text, text, jsonb, text[]) to authenticated;
grant execute on function public.get_assignable_roles() to authenticated;
grant execute on function public.get_platform_stats() to authenticated;
grant execute on function public.get_permission_catalog() to authenticated;
grant execute on function public.get_invitation_preview(text) to anon, authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['users', 'tournaments', 'fixtures', 'matches', 'invitations', 'audit_logs'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end $$;
