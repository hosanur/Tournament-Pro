-- Staff approval workflow: new/invited accounts stay pending until the designated
-- approver activates them. Safe to re-run. Apply after 0006.

-- ---------------------------------------------------------------------------
-- Allow a pending user status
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
       and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.users drop constraint %I', v_constraint);
  end loop;
end $$;

alter table public.users
  add constraint users_status_check check (status in ('active', 'pending', 'suspended'));

-- ---------------------------------------------------------------------------
-- First sign-in creates a pending staff profile (except the designated approver)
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
  v_is_approver boolean := lower(v_email) = 'hossenahmedjony@gmail.com';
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
      case when v_is_approver then 'super_admin' else 'public_viewer' end,
      case when v_is_approver then 'active' else 'pending' end,
      '{}'::jsonb, '{}'::text[], now(), now(), now()
    ) returning * into v_row;
  else
    update public.users
       set last_login_at = now(),
           updated_at = now(),
           email = case when coalesce(email, '') = '' then v_email else email end,
           display_name = case when v_name is not null and display_name in ('', 'Member') then v_name else display_name end,
           photo_url = case when v_photo is not null then v_photo else photo_url end,
           role = case when v_is_approver then 'super_admin' else role end,
           status = case when v_is_approver then 'active' else status end
     where uid = v_uid
    returning * into v_row;
  end if;

  return to_jsonb(v_row);
end;
$$;

-- ---------------------------------------------------------------------------
-- Accepting an invitation assigns the requested role but still requires approval
-- ---------------------------------------------------------------------------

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
  if not found or v_actor.status = 'suspended' then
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
     set role = v_role, status = 'pending', tournament_ids = v_new_ids, updated_at = now()
   where uid = v_uid;

  update public.invitations
     set status = 'accepted', accepted_by = v_uid, accepted_at = now()
   where id = v_invite.id;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'invitation.accepted', v_uid, v_email, v_uid,
    jsonb_build_object('role', v_role, 'invitationId', v_invite.id, 'requiresApproval', true)
  );

  return jsonb_build_object('uid', v_uid, 'role', v_role, 'invitation_id', v_invite.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Designated approver
-- ---------------------------------------------------------------------------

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
  if v_role not in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator', 'public_viewer') then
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

-- ---------------------------------------------------------------------------
-- Bootstrap the designated approver and put every other account in pending.
-- This runs before the approval guard so re-applying the migration can always
-- promote the designated approver, even if an older profile was pending.
-- ---------------------------------------------------------------------------

insert into public.users (
  uid, email, display_name, role, status,
  permission_overrides, tournament_ids, created_at, updated_at
)
select
  au.id,
  lower(au.email),
  coalesce(nullif(au.raw_user_meta_data ->> 'display_name', ''), split_part(au.email, '@', 1)),
  'super_admin',
  'active',
  '{}'::jsonb,
  '{}'::text[],
  now(),
  now()
from auth.users au
where lower(au.email) = 'hossenahmedjony@gmail.com'
on conflict (uid) do update
   set role = 'super_admin',
       status = 'active',
       email = excluded.email;

update public.users
   set status = 'pending', updated_at = now()
 where lower(coalesce(email, '')) <> 'hossenahmedjony@gmail.com';

-- Server-side guard: no activation of a pending account except through the
-- designated approver, including direct table writes by other staff roles.
create or replace function public.guard_user_approval()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'active' then
    -- The designated approver must be able to bootstrap themselves on first sign-in.
    if lower(coalesce(new.email, '')) = 'hossenahmedjony@gmail.com' then
      return new;
    end if;
    if auth.uid() is null or not exists (
      select 1
        from public.users
       where uid = auth.uid()
         and status = 'active'
         and role = 'super_admin'
         and lower(coalesce(email, '')) = 'hossenahmedjony@gmail.com'
    ) then
      raise exception 'Only hossenahmedjony@gmail.com can approve pending accounts.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists users_approval_guard on public.users;
create trigger users_approval_guard
  before update on public.users
  for each row execute function public.guard_user_approval();

-- ---------------------------------------------------------------------------
-- Dashboard counter for pending staff accounts
-- ---------------------------------------------------------------------------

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

  select count(*) into v_tournaments from public.tournaments;

  if v_actor.role = 'super_admin' then
    select count(*) into v_users from public.users;
    select count(*) into v_staff from public.users
      where role in ('super_admin', 'tournament_admin', 'fixture_manager', 'match_operator');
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

revoke all on function public.approve_user_access(uuid, text) from public;
grant execute on function public.approve_user_access(uuid, text) to authenticated;
