-- Tournament Pro — tournament registration + manual payment verification.
-- Safe to re-run. Apply after 0010_player_photos.sql.
--
-- Payment model: the user sends money to an admin-configured bKash/Nagad/Rocket/bank
-- number, submits the TrxID and a screenshot, and only an authorised admin can mark
-- the payment paid. No client can confirm a payment or approve its own registration.
-- No card data is stored anywhere.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tournament registration settings
-- ---------------------------------------------------------------------------

alter table public.tournaments
  add column if not exists entry_fee numeric(12, 2) not null default 0,
  add column if not exists max_participants integer not null default 0,
  add column if not exists registration_open boolean not null default false,
  add column if not exists registration_deadline timestamptz;

do $$
begin
  alter table public.tournaments
    add constraint tournaments_entry_fee_check check (entry_fee >= 0);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.tournaments
    add constraint tournaments_max_participants_check check (max_participants >= 0);
exception when duplicate_object then null;
end $$;

-- Staff accounts keep the historical default. New public accounts are `player`.
alter table public.users
  add column if not exists account_type text not null default 'staff';

do $$
begin
  alter table public.users
    add constraint users_account_type_check check (account_type in ('staff', 'player'));
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- Registrations
-- ---------------------------------------------------------------------------

create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  registration_code text not null unique,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  team_name text not null,
  captain_name text not null,
  phone text not null,
  email text not null,
  team_members text not null default '',
  game_id text not null,
  payment_method text not null,
  payment_number text not null default '',
  transaction_id text not null,
  screenshot_path text,
  amount numeric(12, 2) not null,
  status text not null default 'pending',
  payment_status text not null default 'pending',
  payment_verified_at timestamptz,
  payment_verified_by uuid,
  reviewed_at timestamptz,
  reviewed_by uuid,
  rejection_reason text,
  version integer not null default 1,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  alter table public.registrations
    add constraint registrations_payment_method_check
    check (payment_method in ('bKash', 'Nagad', 'Rocket', 'Bank Transfer', 'Bank Card'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.registrations
    add constraint registrations_status_check
    check (status in ('pending', 'confirmed', 'rejected', 'cancelled'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.registrations
    add constraint registrations_payment_status_check
    check (payment_status in ('pending', 'paid', 'failed'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.registrations
    add constraint registrations_amount_check check (amount >= 0);
exception when duplicate_object then null;
end $$;

create index if not exists registrations_tournament_id_idx on public.registrations (tournament_id);
create index if not exists registrations_user_id_idx on public.registrations (user_id);
create index if not exists registrations_created_at_idx on public.registrations (created_at desc);
create index if not exists registrations_status_idx on public.registrations (status);
create index if not exists registrations_payment_status_idx on public.registrations (payment_status);

-- A person/team cannot occupy the same tournament twice, and the same TrxID
-- cannot be used for two live payments. Rejected/cancelled rows are kept for audit.
create unique index if not exists registrations_one_active_per_user
  on public.registrations (tournament_id, user_id)
  where status not in ('cancelled', 'rejected');
create unique index if not exists registrations_one_active_per_phone
  on public.registrations (tournament_id, lower(phone))
  where status not in ('cancelled', 'rejected');
create unique index if not exists registrations_one_active_per_game_id
  on public.registrations (tournament_id, lower(game_id))
  where status not in ('cancelled', 'rejected');
create unique index if not exists registrations_unique_live_transaction
  on public.registrations (payment_method, lower(transaction_id))
  where payment_status in ('pending', 'paid');

-- ---------------------------------------------------------------------------
-- Public payment configuration (admin editable from Website content)
-- ---------------------------------------------------------------------------

insert into public.site_content (key, label, value, is_public) values
  ('payment_bkash', 'bKash payment number', 'bKash Send Money: 01700-000000 (Demo number — replace in Website content)', true),
  ('payment_nagad', 'Nagad payment number', 'Nagad Send Money: 01800-000000 (Demo number — replace in Website content)', true),
  ('payment_rocket', 'Rocket payment number', 'Rocket Send Money: 01900-000000 (Demo number — replace in Website content)', true),
  ('payment_bank', 'Bank / card transfer details', 'Bank transfer: Tournament Pro · Account 0000000000 · Branch: Main. Card payments are verified through the same manual transfer review.', true),
  ('payment_instructions', 'Payment instructions', '1) Send the exact entry fee to one of the numbers above. 2) Copy the transaction ID from the confirmation message. 3) Upload a screenshot of the confirmation. 4) Submit. Your entry is confirmed only after an admin verifies the transaction and approves the registration.', true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Permissions: registrations.view / registrations.manage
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
      'invitations.view', 'settings.view', 'registrations.view', 'registrations.manage'
    );
  elsif v_role = 'fixture_manager' then
    return p_permission in (
      'admin.access', 'tournaments.view', 'fixtures.view', 'fixtures.manage',
      'matches.view', 'teams.view', 'players.view', 'announcements.view',
      'settings.view', 'registrations.view'
    );
  elsif v_role = 'match_operator' then
    return p_permission in (
      'admin.access', 'tournaments.view', 'fixtures.view', 'matches.view',
      'matches.operate', 'teams.view', 'players.view', 'announcements.view',
      'registrations.view'
    );
  elsif v_role = 'public_viewer' then
    return p_permission in (
      'tournaments.view', 'fixtures.view', 'matches.view', 'teams.view',
      'players.view', 'announcements.view', 'content.view'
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
    'registrations.view', 'registrations.manage'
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

-- ---------------------------------------------------------------------------
-- Player accounts: public email/password signup is active; invited staff stay pending
-- ---------------------------------------------------------------------------

create or replace function public.ensure_user_profile()
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_meta jsonb := coalesce(auth.jwt() -> 'user_metadata', '{}'::jsonb);
  v_name text := nullif(coalesce(
    v_meta ->> 'display_name', v_meta ->> 'name',
    auth.jwt() ->> 'display_name', auth.jwt() ->> 'name', ''
  ), '');
  v_photo text := nullif(coalesce(
    v_meta ->> 'avatar_url', v_meta ->> 'photo_url',
    auth.jwt() ->> 'avatar_url', auth.jwt() ->> 'picture', ''
  ), '');
  v_is_approver boolean := v_email = 'hossenahmedjony@gmail.com';
  v_has_staff_invite boolean := exists (
    select 1 from public.invitations
    where lower(coalesce(email, '')) = v_email and status = 'pending'
  );
  v_row public.users;
begin
  if v_uid is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;

  select * into v_row from public.users where uid = v_uid;

  if not found then
    insert into public.users (
      uid, email, display_name, photo_url, role, status, account_type,
      permission_overrides, tournament_ids, created_at, updated_at, last_login_at
    ) values (
      v_uid, v_email, coalesce(v_name, split_part(v_email, '@', 1), 'Player'), v_photo,
      case when v_is_approver then 'super_admin' else 'public_viewer' end,
      case when v_is_approver then 'active' when v_has_staff_invite then 'pending' else 'active' end,
      case when v_is_approver or v_has_staff_invite then 'staff' else 'player' end,
      '{}'::jsonb, '{}'::text[], now(), now(), now()
    ) returning * into v_row;
  else
    update public.users
       set last_login_at = now(),
           updated_at = now(),
           email = case when coalesce(email, '') = '' then v_email else email end,
           display_name = case when v_name is not null and display_name in ('', 'Member', 'Player') then v_name else display_name end,
           photo_url = case when v_photo is not null then v_photo else photo_url end,
           role = case when v_is_approver then 'super_admin' else role end,
           status = case when v_is_approver then 'active' else status end,
           account_type = case when v_is_approver then 'staff' else account_type end
     where uid = v_uid
    returning * into v_row;
  end if;

  return to_jsonb(v_row);
end;
$$;

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

create or replace function public.require_registration_manager()
returns public.users
language plpgsql stable security definer set search_path = public
as $$
declare
  v_actor public.users;
begin
  select * into v_actor from public.users where uid = auth.uid();
  if not found or v_actor.status <> 'active' or not public.has_permission('registrations.manage') then
    raise exception 'This action requires payment verification permission.' using errcode = '42501';
  end if;
  return v_actor;
end;
$$;

create or replace function public.require_registration_viewer()
returns public.users
language plpgsql stable security definer set search_path = public
as $$
declare
  v_actor public.users;
begin
  select * into v_actor from public.users where uid = auth.uid();
  if not found or v_actor.status <> 'active' or not public.has_permission('registrations.view') then
    raise exception 'This action requires registration access.' using errcode = '42501';
  end if;
  return v_actor;
end;
$$;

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
    'phone', p_row.phone,
    'email', p_row.email,
    'teamMembers', p_row.team_members,
    'gameId', p_row.game_id,
    'paymentMethod', p_row.payment_method,
    'paymentNumber', p_row.payment_number,
    'transactionId', p_row.transaction_id,
    'screenshotPath', p_row.screenshot_path,
    'amount', p_row.amount,
    'status', p_row.status,
    'paymentStatus', p_row.payment_status,
    'paymentVerifiedAt', p_row.payment_verified_at,
    'reviewedAt', p_row.reviewed_at,
    'rejectionReason', p_row.rejection_reason,
    'version', p_row.version,
    'createdAt', p_row.created_at,
    'updatedAt', p_row.updated_at
  );
$$;

revoke all on function public.require_registration_manager() from public;
revoke all on function public.require_registration_viewer() from public;
revoke all on function public.registration_json(public.registrations) from public;

-- ---------------------------------------------------------------------------
-- Public slot/fee information (safe for anonymous tournament cards)
-- ---------------------------------------------------------------------------

create or replace function public.get_registration_slot_info(p_tournament_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_tournament public.tournaments;
  v_taken integer := 0;
  v_available integer;
  v_is_open boolean;
begin
  select * into v_tournament from public.tournaments where id = p_tournament_id;
  if not found then
    return jsonb_build_object(
      'tournamentId', p_tournament_id, 'entryFee', 0, 'maxParticipants', 0,
      'taken', 0, 'availableSlots', 0, 'registrationOpen', false, 'isOpen', false
    );
  end if;

  select count(*)::integer into v_taken
    from public.registrations
   where tournament_id = p_tournament_id
     and status not in ('cancelled', 'rejected');

  v_available := case
    when v_tournament.max_participants > 0 then greatest(v_tournament.max_participants - v_taken, 0)
    else null
  end;

  v_is_open := v_tournament.visibility = 'public'
    and v_tournament.status = 'registration'
    and v_tournament.registration_open
    and (v_tournament.registration_deadline is null or v_tournament.registration_deadline > now())
    and (v_tournament.max_participants = 0 or v_taken < v_tournament.max_participants);

  return jsonb_build_object(
    'tournamentId', p_tournament_id,
    'entryFee', v_tournament.entry_fee,
    'maxParticipants', v_tournament.max_participants,
    'taken', v_taken,
    'availableSlots', v_available,
    'registrationOpen', v_tournament.registration_open,
    'registrationDeadline', v_tournament.registration_deadline,
    'isOpen', v_is_open
  );
end;
$$;

revoke all on function public.get_registration_slot_info(uuid) from public;
grant execute on function public.get_registration_slot_info(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Registration lifecycle RPCs
-- ---------------------------------------------------------------------------

create or replace function public.create_registration(
  p_tournament_id uuid,
  p_team_name text,
  p_captain_name text,
  p_phone text,
  p_email text,
  p_team_members text,
  p_game_id text,
  p_payment_method text,
  p_payment_number text,
  p_transaction_id text,
  p_amount numeric,
  p_screenshot_path text
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_actor public.users;
  v_tournament public.tournaments;
  v_slot jsonb;
  v_code text;
  v_row public.registrations;
begin
  if v_uid is null then
    raise exception 'Sign in with a player account before registering.' using errcode = '42501';
  end if;

  select * into v_actor from public.users where uid = v_uid;
  if not found or v_actor.status <> 'active' then
    raise exception 'Your account must be active before registering.' using errcode = '42501';
  end if;

  select * into v_tournament from public.tournaments where id = p_tournament_id;
  if not found then
    raise exception 'Tournament not found.' using errcode = '22023';
  end if;
  if v_tournament.entry_fee <= 0 then
    raise exception 'The organiser has not configured an entry fee for this tournament yet.' using errcode = 'P0001';
  end if;

  v_slot := public.get_registration_slot_info(p_tournament_id);
  if (v_slot ->> 'isOpen')::boolean is not true then
    raise exception 'Registration is closed or all slots are filled for this tournament.' using errcode = 'P0001';
  end if;
  if coalesce(p_amount, 0) <> v_tournament.entry_fee then
    raise exception 'The submitted amount does not match the tournament entry fee.' using errcode = '22023';
  end if;
  if p_payment_method not in ('bKash', 'Nagad', 'Rocket', 'Bank Transfer', 'Bank Card') then
    raise exception 'Choose a supported payment method.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_team_name, '')), '') is null
     or nullif(btrim(coalesce(p_captain_name, '')), '') is null
     or nullif(btrim(coalesce(p_phone, '')), '') is null
     or nullif(btrim(coalesce(p_email, '')), '') is null
     or nullif(btrim(coalesce(p_game_id, '')), '') is null then
    raise exception 'Complete every required registration field.' using errcode = '22023';
  end if;
  if length(trim(p_phone)) not between 8 and 20 or trim(p_phone) !~ '^[0-9+() -]+$' then
    raise exception 'Enter a valid phone number.' using errcode = '22023';
  end if;
  if trim(p_email) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if length(trim(p_transaction_id)) < 4 then
    raise exception 'Enter the transaction ID from your payment confirmation.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_screenshot_path, '')), '') is null
     or split_part(p_screenshot_path, '/', 1) <> v_uid::text then
    raise exception 'Upload a payment screenshot before submitting.' using errcode = '22023';
  end if;

  v_code := 'TRP-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.registrations (
    registration_code, tournament_id, user_id, team_name, captain_name, phone, email,
    team_members, game_id, payment_method, payment_number, transaction_id, screenshot_path,
    amount, status, payment_status, created_by
  ) values (
    v_code, p_tournament_id, v_uid, btrim(p_team_name), btrim(p_captain_name), btrim(p_phone),
    lower(btrim(p_email)), coalesce(btrim(p_team_members), ''), btrim(p_game_id),
    p_payment_method, btrim(coalesce(p_payment_number, '')), upper(btrim(p_transaction_id)),
    p_screenshot_path, v_tournament.entry_fee, 'pending', 'pending', v_uid
  ) returning * into v_row;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'registration.created', v_uid, coalesce(lower(v_actor.email), ''), v_uid,
    jsonb_build_object(
      'id', v_row.id, 'code', v_code, 'tournamentId', v_row.tournament_id,
      'amount', v_row.amount, 'paymentMethod', v_row.payment_method
    )
  );

  return public.registration_json(v_row);
exception
  when unique_violation then
    raise exception 'You already have an entry for this tournament, or this transaction ID was already submitted.' using errcode = '23505';
end;
$$;

create or replace function public.resubmit_registration_payment(
  p_registration_id uuid,
  p_payment_method text,
  p_payment_number text,
  p_transaction_id text,
  p_screenshot_path text
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.registrations;
begin
  if v_uid is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;
  if p_payment_method not in ('bKash', 'Nagad', 'Rocket', 'Bank Transfer', 'Bank Card') then
    raise exception 'Choose a supported payment method.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_transaction_id, ''))) < 4 then
    raise exception 'Enter a valid transaction ID.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_screenshot_path, '')), '') is null
     or split_part(p_screenshot_path, '/', 1) <> v_uid::text then
    raise exception 'Upload a new payment screenshot.' using errcode = '22023';
  end if;

  select * into v_row from public.registrations where id = p_registration_id for update;
  if not found or v_row.user_id <> v_uid then
    raise exception 'Registration not found.' using errcode = '22023';
  end if;
  if v_row.payment_status <> 'failed' then
    raise exception 'Only a failed payment can be resubmitted.' using errcode = 'P0001';
  end if;

  update public.registrations
     set payment_method = p_payment_method,
         payment_number = btrim(coalesce(p_payment_number, '')),
         transaction_id = upper(btrim(p_transaction_id)),
         screenshot_path = p_screenshot_path,
         payment_status = 'pending',
         status = 'pending',
         rejection_reason = null,
         version = version + 1,
         updated_at = now()
   where id = p_registration_id
  returning * into v_row;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values ('registration.payment_resubmitted', v_uid, '', v_uid, jsonb_build_object('id', v_row.id, 'version', v_row.version));

  return public.registration_json(v_row);
exception
  when unique_violation then
    raise exception 'This transaction ID was already submitted.' using errcode = '23505';
end;
$$;

create or replace function public.verify_registration_payment(
  p_registration_id uuid,
  p_expected_version integer,
  p_note text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_registration_manager();
  v_row public.registrations;
begin
  select * into v_row from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception 'Registration not found.' using errcode = '22023';
  end if;
  if v_row.version <> p_expected_version then
    raise exception 'This registration changed while you were reviewing it. Refresh and try again.' using errcode = '40001';
  end if;
  if v_row.payment_status <> 'pending' then
    raise exception 'Only a pending payment can be verified.' using errcode = 'P0001';
  end if;

  update public.registrations
     set payment_status = 'paid',
         payment_verified_at = now(),
         payment_verified_by = auth.uid(),
         version = version + 1,
         updated_at = now()
   where id = p_registration_id
  returning * into v_row;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'registration.payment_verified', auth.uid(), coalesce(lower(v_actor.email), ''), v_row.user_id,
    jsonb_build_object(
      'id', v_row.id, 'code', v_row.registration_code, 'transactionId', v_row.transaction_id,
      'amount', v_row.amount, 'version', v_row.version,
      'note', nullif(trim(coalesce(p_note, '')), '')
    )
  );

  return public.registration_json(v_row);
end;
$$;

create or replace function public.fail_registration_payment(
  p_registration_id uuid,
  p_expected_version integer,
  p_note text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_registration_manager();
  v_row public.registrations;
begin
  select * into v_row from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception 'Registration not found.' using errcode = '22023';
  end if;
  if v_row.version <> p_expected_version then
    raise exception 'This registration changed while you were reviewing it. Refresh and try again.' using errcode = '40001';
  end if;
  if v_row.payment_status <> 'pending' then
    raise exception 'Only a pending payment can be marked as failed.' using errcode = 'P0001';
  end if;

  update public.registrations
     set payment_status = 'failed',
         rejection_reason = nullif(trim(coalesce(p_note, '')), ''),
         version = version + 1,
         updated_at = now()
   where id = p_registration_id
  returning * into v_row;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'registration.payment_failed', auth.uid(), coalesce(lower(v_actor.email), ''), v_row.user_id,
    jsonb_build_object('id', v_row.id, 'code', v_row.registration_code, 'version', v_row.version)
  );

  return public.registration_json(v_row);
end;
$$;

create or replace function public.approve_registration(
  p_registration_id uuid,
  p_expected_version integer
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_registration_manager();
  v_row public.registrations;
  v_tournament public.tournaments;
  v_confirmed integer := 0;
begin
  select * into v_row from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception 'Registration not found.' using errcode = '22023';
  end if;
  if v_row.version <> p_expected_version then
    raise exception 'This registration changed while you were reviewing it. Refresh and try again.' using errcode = '40001';
  end if;
  if v_row.payment_status <> 'paid' then
    raise exception 'Verify the payment before approving this registration.' using errcode = 'P0001';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'Only a pending registration can be approved.' using errcode = 'P0001';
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

  update public.registrations
     set status = 'confirmed',
         reviewed_at = now(),
         reviewed_by = auth.uid(),
         rejection_reason = null,
         version = version + 1,
         updated_at = now()
   where id = p_registration_id
  returning * into v_row;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values (
    'registration.approved', auth.uid(), coalesce(lower(v_actor.email), ''), v_row.user_id,
    jsonb_build_object('id', v_row.id, 'code', v_row.registration_code, 'amount', v_row.amount, 'version', v_row.version)
  );

  return public.registration_json(v_row);
end;
$$;

create or replace function public.reject_registration(
  p_registration_id uuid,
  p_expected_version integer,
  p_reason text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_actor public.users := public.require_registration_manager();
  v_row public.registrations;
begin
  select * into v_row from public.registrations where id = p_registration_id for update;
  if not found then
    raise exception 'Registration not found.' using errcode = '22023';
  end if;
  if v_row.version <> p_expected_version then
    raise exception 'This registration changed while you were reviewing it. Refresh and try again.' using errcode = '40001';
  end if;
  if v_row.status not in ('pending', 'confirmed') then
    raise exception 'This registration is already closed.' using errcode = 'P0001';
  end if;

  update public.registrations
     set status = 'rejected',
         rejection_reason = nullif(trim(coalesce(p_reason, '')), ''),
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

create or replace function public.cancel_registration(
  p_registration_id uuid,
  p_expected_version integer
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.registrations;
begin
  if v_uid is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;

  select * into v_row from public.registrations where id = p_registration_id for update;
  if not found or v_row.user_id <> v_uid then
    raise exception 'Registration not found.' using errcode = '22023';
  end if;
  if v_row.version <> p_expected_version then
    raise exception 'This registration changed. Refresh and try again.' using errcode = '40001';
  end if;
  if v_row.status not in ('pending', 'confirmed') then
    raise exception 'This registration is already closed.' using errcode = 'P0001';
  end if;

  update public.registrations
     set status = 'cancelled', version = version + 1, updated_at = now()
   where id = p_registration_id
  returning * into v_row;

  insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
  values ('registration.cancelled', v_uid, '', v_uid, jsonb_build_object('id', v_row.id, 'code', v_row.registration_code));

  return public.registration_json(v_row);
end;
$$;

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
    count(*) filter (where status = 'pending')::integer,
    count(*) filter (where status = 'confirmed')::integer,
    count(*) filter (where status = 'rejected')::integer,
    count(*) filter (where status = 'cancelled')::integer,
    count(*) filter (where payment_status = 'pending')::integer,
    count(*) filter (where payment_status = 'paid')::integer,
    count(*) filter (where payment_status = 'failed')::integer,
    coalesce(sum(amount) filter (where payment_status = 'paid'), 0),
    coalesce(sum(amount) filter (where payment_status = 'paid' and status = 'confirmed'), 0)
  into v_total, v_pending, v_confirmed, v_rejected, v_cancelled,
       v_payment_pending, v_payment_paid, v_payment_failed,
       v_verified_revenue, v_confirmed_revenue
  from public.registrations;

  select coalesce(jsonb_agg(jsonb_build_object(
    'tournamentId', t.id,
    'tournamentName', t.name,
    'registrations', count(r.id),
    'confirmed', count(r.id) filter (where r.status = 'confirmed'),
    'revenue', coalesce(sum(r.amount) filter (where r.payment_status = 'paid'), 0)
  ) order by t.name), '[]'::jsonb)
  into v_by_tournament
  from public.tournaments t
  left join public.registrations r on r.tournament_id = t.id
  group by t.id, t.name;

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

revoke all on function public.create_registration(uuid, text, text, text, text, text, text, text, text, text, numeric, text) from public;
revoke all on function public.resubmit_registration_payment(uuid, text, text, text, text) from public;
revoke all on function public.verify_registration_payment(uuid, integer, text) from public;
revoke all on function public.fail_registration_payment(uuid, integer, text) from public;
revoke all on function public.approve_registration(uuid, integer) from public;
revoke all on function public.reject_registration(uuid, integer, text) from public;
revoke all on function public.cancel_registration(uuid, integer) from public;
revoke all on function public.get_registration_stats() from public;

grant execute on function public.create_registration(uuid, text, text, text, text, text, text, text, text, text, numeric, text) to authenticated;
grant execute on function public.resubmit_registration_payment(uuid, text, text, text, text) to authenticated;
grant execute on function public.verify_registration_payment(uuid, integer, text) to authenticated;
grant execute on function public.fail_registration_payment(uuid, integer, text) to authenticated;
grant execute on function public.approve_registration(uuid, integer) to authenticated;
grant execute on function public.reject_registration(uuid, integer, text) to authenticated;
grant execute on function public.cancel_registration(uuid, integer) to authenticated;
grant execute on function public.get_registration_stats() to authenticated;

-- Internal helpers stay server-side only.
revoke all on function public.require_registration_manager() from anon, authenticated;
revoke all on function public.require_registration_viewer() from anon, authenticated;
revoke all on function public.registration_json(public.registrations) from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row level security: owners and authorised staff may read; writes go through RPCs
-- ---------------------------------------------------------------------------

alter table public.registrations enable row level security;

drop policy if exists registrations_select on public.registrations;
create policy registrations_select on public.registrations
  for select to authenticated
  using (user_id = auth.uid() or public.has_permission('registrations.view'));

revoke all on public.registrations from anon, authenticated;
grant select on public.registrations to authenticated;

alter table public.registrations replica identity full;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'registrations'
  ) then
    alter publication supabase_realtime add table public.registrations;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Private screenshot storage: only the uploader or authorised staff can read
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-screenshots', 'payment-screenshots', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Payment screenshots: owner or staff can read" on storage.objects;
create policy "Payment screenshots: owner or staff can read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'payment-screenshots'
    and (
      split_part(name, '/', 1) = auth.uid()::text
      or public.has_permission('registrations.view')
    )
  );

drop policy if exists "Payment screenshots: active user can upload own" on storage.objects;
create policy "Payment screenshots: active user can upload own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'payment-screenshots'
    and split_part(name, '/', 1) = auth.uid()::text
    and exists (select 1 from public.users where uid = auth.uid() and status = 'active')
  );

drop policy if exists "Payment screenshots: owner or manager can remove" on storage.objects;
create policy "Payment screenshots: owner or manager can remove" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'payment-screenshots'
    and (
      split_part(name, '/', 1) = auth.uid()::text
      or public.has_permission('registrations.manage')
    )
  );
