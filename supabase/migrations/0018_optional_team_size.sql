-- Tournament Pro — allow 0 players per team.
-- 0 means no fixed squad limit: the guest form starts with no player boxes and
-- the organiser can still register up to 30 optional players.
-- Apply after 0017_push_notifications.sql.

do $$
begin
  alter table public.tournaments drop constraint if exists tournaments_team_size_check;
  alter table public.tournaments
    add constraint tournaments_team_size_check check (team_size between 0 and 30);
exception when duplicate_object then null;
end $$;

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
  v_team_size_limit integer;
  v_captain text;
  v_row public.registrations;
begin
  select * into v_tournament from public.tournaments
   where id = p_tournament_id and visibility = 'public';
  if not found then
    raise exception 'Tournament not found.' using errcode = '22023';
  end if;

  v_team_size_limit := case when v_tournament.team_size > 0 then v_tournament.team_size else 30 end;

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
  if v_tournament.team_size > 0
     and nullif(btrim(regexp_replace(coalesce(p_team_players -> 0 ->> 'name', ''), '\s+', ' ', 'g')), '') is null then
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

  if v_tournament.team_size > 0 and jsonb_array_length(v_team_players) < 1 then
    raise exception 'Add between 1 and % players to the squad.', v_team_size_limit using errcode = '22023';
  end if;
  if jsonb_array_length(v_team_players) > v_team_size_limit then
    raise exception 'A team can have at most % players.', v_team_size_limit using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_team_players) as player(value)
     where length(value ->> 'name') < 2 or length(value ->> 'name') > 80
  ) then
    raise exception 'Enter a full name in every player box you fill.' using errcode = '22023';
  end if;

  -- With no fixed squad, a nameless registration uses the team name in the
  -- non-null captain column until an organiser adds the real captain.
  v_captain := coalesce(nullif(v_team_players -> 0 ->> 'name', ''), btrim(p_team_name));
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
