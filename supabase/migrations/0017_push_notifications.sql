-- Tournament Pro — opt-in browser push notifications.
-- Safe to re-run. Apply after 0016_team_players_and_no_game_id.sql.
--
-- The Edge Function URL and trigger secret are inserted into push_settings
-- after the function is deployed. No secrets are stored in this file.

create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------------
-- Subscriptions and shared settings
-- ---------------------------------------------------------------------------

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.push_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
alter table public.push_settings enable row level security;

-- The Edge Function uses the service role to read subscriptions and prune dead endpoints.
grant select, delete on public.push_subscriptions to service_role;
grant select on public.push_settings to service_role;

drop policy if exists "Anyone can register a push subscription" on public.push_subscriptions;
create policy "Anyone can register a push subscription"
  on public.push_subscriptions for insert to anon, authenticated
  with check (
    length(coalesce(endpoint, '')) > 20
    and length(coalesce(p256dh, '')) > 10
    and length(coalesce(auth, '')) > 10
  );

-- ---------------------------------------------------------------------------
-- Client RPCs
-- ---------------------------------------------------------------------------

create or replace function public.push_register_subscription(
  p_visitor_id uuid,
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_visitor_id is null
     or length(coalesce(p_endpoint, '')) <= 20
     or length(coalesce(p_p256dh, '')) <= 10
     or length(coalesce(p_auth, '')) <= 10 then
    raise exception 'Invalid push subscription.' using errcode = '22023';
  end if;

  insert into public.push_subscriptions (visitor_id, endpoint, p256dh, auth, user_agent, updated_at)
  values (p_visitor_id, p_endpoint, p_p256dh, p_auth, coalesce(p_user_agent, ''), now())
  on conflict (endpoint) do update
    set visitor_id = excluded.visitor_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent,
        updated_at = now();
end;
$$;

revoke all on function public.push_register_subscription(uuid, text, text, text, text) from public;
grant execute on function public.push_register_subscription(uuid, text, text, text, text) to anon, authenticated;

create or replace function public.push_unregister_subscription(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.push_subscriptions where endpoint = p_endpoint;
end;
$$;

revoke all on function public.push_unregister_subscription(text) from public;
grant execute on function public.push_unregister_subscription(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Dispatch helper. Missing settings simply skip delivery (safe before setup).
-- ---------------------------------------------------------------------------

create or replace function public.push_queue_event(
  p_kind text,
  p_title text,
  p_body text,
  p_url text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_secret text;
begin
  select value into v_url from public.push_settings where key = 'function_url';
  select value into v_secret from public.push_settings where key = 'trigger_secret';
  if v_url is null or v_secret is null then
    return;
  end if;

  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-secret', v_secret
    ),
    body := jsonb_build_object(
      'kind', p_kind,
      'title', p_title,
      'body', coalesce(p_body, ''),
      'url', coalesce(p_url, '/')
    )
  );
end;
$$;

revoke all on function public.push_queue_event(text, text, text, text) from public;

-- ---------------------------------------------------------------------------
-- Event triggers — only public tournaments produce visitor notifications.
-- ---------------------------------------------------------------------------

create or replace function public.push_on_tournament_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.visibility = 'public' then
    perform public.push_queue_event(
      'tournament',
      'New tournament: ' || new.name,
      coalesce(nullif(btrim(new.location), ''), 'Open the tournament to see fixtures and details.'),
      '/tournaments/' || new.id::text
    );
  end if;
  return null;
end;
$$;

drop trigger if exists push_tournament_after_insert on public.tournaments;
create trigger push_tournament_after_insert
  after insert on public.tournaments
  for each row execute function public.push_on_tournament_insert();

create or replace function public.push_on_match_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_visibility text;
  v_title text;
begin
  select visibility into v_visibility from public.tournaments where id = new.tournament_id;
  if v_visibility is distinct from 'public' then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    if new.status = old.status or new.status <> 'live' then
      return null;
    end if;
    v_title := 'Match is live';
  elsif new.status = 'live' then
    v_title := 'Match is live';
  else
    v_title := 'New match added';
  end if;

  perform public.push_queue_event(
    'match',
    v_title,
    btrim(coalesce(new.team_a, '') || ' vs ' || coalesce(new.team_b, '') ||
          case when btrim(coalesce(new.title, '')) <> '' then ' · ' || new.title else '' end),
    '/live'
  );
  return null;
end;
$$;

drop trigger if exists push_match_after_change on public.matches;
create trigger push_match_after_change
  after insert or update of status on public.matches
  for each row execute function public.push_on_match_change();

create or replace function public.push_on_match_event_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_visibility text;
  v_player text;
  v_team text;
  v_title text;
begin
  select visibility into v_visibility from public.tournaments where id = new.tournament_id;
  if v_visibility is distinct from 'public' then
    return null;
  end if;

  select display_name into v_player from public.players where id = new.player_id;
  select name into v_team from public.teams where id = new.team_id;

  v_title := case new.event_type
    when 'goal' then 'GOAL!'
    when 'penalty_goal' then 'Penalty goal!'
    when 'own_goal' then 'Own goal'
    when 'yellow_card' then 'Yellow card'
    when 'red_card' then 'Red card'
    else 'Substitution'
  end;

  perform public.push_queue_event(
    'match_event',
    v_title,
    coalesce(v_player, 'Player') ||
      case when coalesce(v_team, '') <> '' then ' · ' || v_team else '' end ||
      ' · ' || new.match_second || '''',
    '/live'
  );
  return null;
end;
$$;

drop trigger if exists push_match_event_after_insert on public.match_events;
create trigger push_match_event_after_insert
  after insert on public.match_events
  for each row execute function public.push_on_match_event_insert();

create or replace function public.push_on_fixture_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_visibility text;
begin
  select visibility into v_visibility from public.tournaments where id = new.tournament_id;
  if v_visibility is distinct from 'public' then
    return null;
  end if;

  perform public.push_queue_event(
    'fixture',
    'New fixture published',
    btrim(new.title || case when coalesce(new.venue, '') <> '' then ' · ' || new.venue else '' end),
    '/live'
  );
  return null;
end;
$$;

drop trigger if exists push_fixture_after_insert on public.fixtures;
create trigger push_fixture_after_insert
  after insert on public.fixtures
  for each row execute function public.push_on_fixture_insert();

create or replace function public.push_on_announcement_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_visibility text;
begin
  if not new.published then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.published then
    return null;
  end if;

  if new.tournament_id is not null then
    select visibility into v_visibility from public.tournaments where id = new.tournament_id;
    if v_visibility is distinct from 'public' then
      return null;
    end if;
  end if;

  perform public.push_queue_event(
    'announcement',
    new.title,
    left(coalesce(new.body, ''), 180),
    case when new.tournament_id is null then '/' else '/tournaments/' || new.tournament_id::text end
  );
  return null;
end;
$$;

drop trigger if exists push_announcement_after_change on public.announcements;
create trigger push_announcement_after_change
  after insert or update of published on public.announcements
  for each row execute function public.push_on_announcement_change();
