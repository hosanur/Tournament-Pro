-- Tournament Pro — per-player registration boxes, captain from the first box,
-- and removal of Game ID from the guest workflow.
-- Safe to re-run. Apply after 0015_organizer_scope_hardening.sql.

-- ---------------------------------------------------------------------------
-- Tournament squad size and stored guest roster
-- ---------------------------------------------------------------------------

alter table public.tournaments
  add column if not exists team_size integer not null default 11;

do $$
begin
  alter table public.tournaments
    add constraint tournaments_team_size_check check (team_size between 1 and 30);
exception when duplicate_object then null;
end $$;

alter table public.registrations
  add column if not exists team_players jsonb not null default '[]'::jsonb;

-- Keep the legacy column for historical records, but stop requiring and indexing it.
alter table public.registrations alter column game_id set default '';
drop index if exists public.registrations_one_active_guest_game_id;
drop index if exists public.registrations_one_active_per_game_id;

-- ---------------------------------------------------------------------------
-- Registration JSON now exposes the ordered squad (first entry is captain)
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
    'teamPlayers', coalesce(p_row.team_players, '[]'::jsonb),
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
-- Registration context tells the form how many player boxes to render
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
    'teamSize', v_tournament.team_size,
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
-- Replace guest registration: no Game ID, ordered teamPlayers JSON, first is captain
-- ---------------------------------------------------------------------------

drop function if exists public.create_guest_registration(uuid, text, text, text, text, text, text, text, text);

create or replace function public.create_guest_registration(
  p_tournament_id uuid,
  p_phone text,
  p_team_name text,
  p_team_players jsonb,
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
  v_team_players jsonb;
  v_captain text;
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

  if nullif(btrim(coalesce(p_phone, '')), '') is null
     or nullif(btrim(coalesce(p_team_name, '')), '') is null
     or jsonb_typeof(coalesce(p_team_players, '[]'::jsonb)) <> 'array' then
    raise exception 'Complete every required registration field.' using errcode = '22023';
  end if;
  if v_phone_digits !~ '^[0-9]{8,15}$' then
    raise exception 'Enter a valid phone number.' using errcode = '22023';
  end if;
  if length(v_trx) < 4 then
    raise exception 'Enter the Transaction ID from your payment confirmation.' using errcode = '22023';
  end if;
  if nullif(btrim(regexp_replace(coalesce(p_team_players -> 0 ->> 'name', ''), '\s+', ' ', 'g')), '') is null then
    raise exception 'Enter the captain name in the first player box.' using errcode = '22023';
  end if;
  if v_method not in ('bKash', 'Nagad', 'Rocket', 'Bank Transfer') then
    raise exception 'Choose a supported payment method.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_screenshot_path, '')), '') is null
     or p_screenshot_path !~ '^guests/[a-f0-9]{32}/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.[a-z0-9]{3,5}$'
     or split_part(p_screenshot_path, '/', 3) <> p_tournament_id::text then
    raise exception 'Upload a payment screenshot for this tournament before submitting.' using errcode = '22023';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'name', player.name,
        'isCaptain', player.position = 1
      )
      order by player.position
    ),
    '[]'::jsonb
  )
  into v_team_players
  from (
    select
      item.ordinality as position,
      btrim(regexp_replace(coalesce(value->>'name', ''), '\s+', ' ', 'g')) as name
    from jsonb_array_elements(p_team_players) with ordinality as item(value, ordinality)
    where nullif(btrim(regexp_replace(coalesce(value->>'name', ''), '\s+', ' ', 'g')), '') is not null
  ) player;

  if jsonb_array_length(v_team_players) < 1
     or jsonb_array_length(v_team_players) > v_tournament.team_size then
    raise exception 'Add between 1 and % players to the squad.', v_tournament.team_size using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_team_players) as player(value)
     where length(value ->> 'name') < 2 or length(value ->> 'name') > 80
  ) then
    raise exception 'Enter a full name in every player box you fill.' using errcode = '22023';
  end if;

  v_captain := v_team_players -> 0 ->> 'name';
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
    select 1 from public.registration_payments
     where payment_method = v_method and upper(btrim(transaction_id)) = v_trx
  ) then
    raise exception 'This Transaction ID was already submitted.' using errcode = '23505';
  end if;

  v_code := 'TRP-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.registrations (
    registration_code, tournament_id, user_id, team_name, captain_name, phone, email,
    team_members, team_players, game_id, payment_method, payment_number, transaction_id,
    screenshot_path, amount, status, payment_status, is_guest, player_details, area_id,
    organizer_id, phone_digits
  ) values (
    v_code, p_tournament_id, null, btrim(p_team_name), v_captain, btrim(p_phone), '',
    coalesce(btrim(p_player_details), ''), v_team_players, '', v_method, v_payment_number, v_trx,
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
      'paymentMethod', v_method, 'players', jsonb_array_length(v_team_players)
    )
  );

  return public.registration_json(v_row);
exception
  when unique_violation then
    raise exception 'You already have an entry for this tournament, or this Transaction ID was already submitted.' using errcode = '23505';
end;
$$;

revoke all on function public.create_guest_registration(uuid, text, text, jsonb, text, text, text, text) from public;
grant execute on function public.create_guest_registration(uuid, text, text, jsonb, text, text, text, text) to anon, authenticated;
