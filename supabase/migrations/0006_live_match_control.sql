-- Full live match control: audited clock lifecycle, event ledger, atomic recalculation,
-- duplicate protection and optimistic concurrency. Safe to re-run. Apply after 0005.

-- ---------------------------------------------------------------------------
-- Match clock state
-- ---------------------------------------------------------------------------

alter table public.matches
  add column if not exists period text not null default 'pre',
  add column if not exists clock_seconds integer not null default 0,
  add column if not exists clock_running boolean not null default false,
  add column if not exists clock_started_at timestamptz,
  add column if not exists version integer not null default 1,
  add column if not exists updated_by uuid;

do $$
begin
  alter table public.matches
    add constraint matches_period_check
    check (period in ('pre', 'first_half', 'half_time', 'second_half', 'full_time', 'cancelled'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.matches
    add constraint matches_clock_seconds_check check (clock_seconds >= 0);
exception when duplicate_object then null;
end $$;

-- Bring legacy live/finished matches into a coherent period on first application.
update public.matches
   set period = case status
     when 'live' then 'first_half'
     when 'completed' then 'full_time'
     when 'cancelled' then 'cancelled'
     else 'pre'
   end
 where period = 'pre' and status <> 'scheduled';

-- ---------------------------------------------------------------------------
-- Event ledger and derived statistics
-- ---------------------------------------------------------------------------

create table if not exists public.match_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  event_type text not null,
  team_id uuid not null references public.teams(id) on delete restrict,
  player_id uuid references public.players(id) on delete restrict,
  related_player_id uuid references public.players(id) on delete restrict,
  match_second integer not null,
  note text not null default '',
  operator_id uuid references public.users(uid) on delete set null,
  idempotency_key text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  alter table public.match_events
    add constraint match_events_type_check
    check (event_type in ('goal', 'own_goal', 'penalty_goal', 'yellow_card', 'red_card', 'substitution'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.match_events
    add constraint match_events_player_check check (
      (event_type = 'substitution' and player_id is not null and related_player_id is not null and player_id <> related_player_id)
      or (event_type <> 'substitution' and player_id is not null and related_player_id is null)
    );
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.match_events
    add constraint match_events_second_check check (match_second between 0 and 20000);
exception when duplicate_object then null;
end $$;

create table if not exists public.match_statistics (
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  goals_for integer not null default 0,
  goals_against integer not null default 0,
  own_goals integer not null default 0,
  penalty_goals integer not null default 0,
  yellow_cards integer not null default 0,
  red_cards integer not null default 0,
  substitutions integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (match_id, team_id)
);

create index if not exists match_events_match_second_idx on public.match_events (match_id, match_second);
create index if not exists match_events_tournament_idx on public.match_events (tournament_id);
create index if not exists match_events_operator_idx on public.match_events (operator_id);
create index if not exists match_statistics_tournament_idx on public.match_statistics (tournament_id);

-- Idempotent retries for one operator; exact signature guard for genuine duplicates.
create unique index if not exists match_events_idempotency_idx
  on public.match_events (operator_id, idempotency_key)
  where idempotency_key is not null and operator_id is not null;

create unique index if not exists match_events_unique_signature
  on public.match_events (
    match_id,
    event_type,
    team_id,
    coalesce(player_id::text, ''),
    coalesce(related_player_id::text, ''),
    match_second
  );

-- ---------------------------------------------------------------------------
-- Row level security: public reads only, all writes through the RPCs below
-- ---------------------------------------------------------------------------

alter table public.match_events enable row level security;
alter table public.match_statistics enable row level security;

drop policy if exists match_events_select on public.match_events;
create policy match_events_select on public.match_events
  for select using (public.tournament_is_public(tournament_id) or public.has_permission('matches.view'));

drop policy if exists match_statistics_select on public.match_statistics;
create policy match_statistics_select on public.match_statistics
  for select using (public.tournament_is_public(tournament_id) or public.has_permission('matches.view'));

grant select on public.match_events, public.match_statistics to anon, authenticated;

-- Lifecycle mutations must go through the version-checked RPCs; a direct table
-- UPDATE would bypass optimistic concurrency and the event ledger.
revoke update on public.matches from authenticated;

-- ---------------------------------------------------------------------------
-- Internal helpers (never granted directly to clients)
-- ---------------------------------------------------------------------------

create or replace function public.require_match_operator()
returns public.users
language plpgsql stable security definer set search_path = public
as $$
  declare
    v_actor public.users;
  begin
    select * into v_actor from public.users where uid = auth.uid();
    if not found or v_actor.status <> 'active' or not public.has_permission('matches.operate') then
      raise exception 'You do not have permission to operate matches.' using errcode = '42501';
    end if;
    return v_actor;
  end;
$$;

create or replace function public.match_state_json(p_match public.matches)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', p_match.id,
    'tournamentId', p_match.tournament_id,
    'title', p_match.title,
    'status', p_match.status,
    'period', p_match.period,
    'clockSeconds', p_match.clock_seconds,
    'clockRunning', p_match.clock_running,
    'clockStartedAt', p_match.clock_started_at,
    'scoreA', p_match.score_a,
    'scoreB', p_match.score_b,
    'version', p_match.version,
    'updatedBy', p_match.updated_by,
    'updatedAt', p_match.updated_at
  );
$$;

create or replace function public.match_event_json(p_event public.match_events)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', p_event.id,
    'matchId', p_event.match_id,
    'tournamentId', p_event.tournament_id,
    'eventType', p_event.event_type,
    'teamId', p_event.team_id,
    'playerId', p_event.player_id,
    'relatedPlayerId', p_event.related_player_id,
    'matchSecond', p_event.match_second,
    'note', p_event.note,
    'operatorId', p_event.operator_id,
    'version', p_event.version,
    'createdAt', p_event.created_at,
    'updatedAt', p_event.updated_at
  );
$$;

/** Validates an event against the match and returns the normalised event type. */
create or replace function public.validate_match_event(
  p_match public.matches,
  p_event_type text,
  p_team_id uuid,
  p_player_id uuid,
  p_related_player_id uuid,
  p_match_second integer
)
returns text
language plpgsql stable security definer set search_path = public
as $$
  declare
    v_type text := lower(trim(coalesce(p_event_type, '')));
    v_server_second integer;
  begin
    if v_type not in ('goal', 'own_goal', 'penalty_goal', 'yellow_card', 'red_card', 'substitution') then
      raise exception 'Choose a valid event type.' using errcode = '22023';
    end if;
    if p_match.team_a_id is null or p_match.team_b_id is null then
      raise exception 'Link both teams to this match before recording events.' using errcode = 'P0001';
    end if;
    if p_team_id is null or p_team_id not in (p_match.team_a_id, p_match.team_b_id) then
      raise exception 'Choose one of the two teams in this match.' using errcode = '22023';
    end if;
    if p_player_id is null then
      raise exception 'Choose the player responsible for this event.' using errcode = '22023';
    end if;

    if not exists (
      select 1 from public.players pl
      where pl.id = p_player_id
        and pl.team_id = p_team_id
        and pl.tournament_id = p_match.tournament_id
        and pl.status = 'active'
    ) then
      raise exception 'That player is not active on the selected team.' using errcode = '22023';
    end if;

    if v_type = 'substitution' then
      if p_related_player_id is null or p_related_player_id = p_player_id then
        raise exception 'A substitution needs two different players.' using errcode = '22023';
      end if;
      if not exists (
        select 1 from public.players pl
        where pl.id = p_related_player_id
          and pl.team_id = p_team_id
          and pl.tournament_id = p_match.tournament_id
          and pl.status = 'active'
      ) then
        raise exception 'The incoming player is not active on the selected team.' using errcode = '22023';
      end if;
    elsif p_related_player_id is not null then
      raise exception 'Only substitutions can have a second player.' using errcode = '22023';
    end if;

    if p_match_second is null or p_match_second < 0 then
      raise exception 'Enter a valid event time.' using errcode = '22023';
    end if;

    v_server_second := p_match.clock_seconds + case
      when p_match.clock_running and p_match.clock_started_at is not null
        then greatest(0, floor(extract(epoch from (now() - p_match.clock_started_at))))::integer
      else 0
    end;
    if p_match_second > v_server_second + 5 then
      raise exception 'Event time cannot be ahead of the match clock.' using errcode = '22023';
    end if;

    return v_type;
  end;
$$;

/**
 * Rebuilds scores and statistics from the event ledger inside the caller's
 * transaction. Does not bump the version; the calling RPC owns that.
 */
create or replace function public.recalculate_match_state(p_match_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
  declare
    v_match public.matches;
    v_score_a integer := 0;
    v_score_b integer := 0;
  begin
    select * into v_match from public.matches where id = p_match_id for update;
    if v_match.id is null then
      raise exception 'Match not found.' using errcode = '22023';
    end if;

    select
      coalesce(sum(case
        when e.event_type in ('goal', 'penalty_goal') and e.team_id = v_match.team_a_id then 1
        when e.event_type = 'own_goal' and e.team_id = v_match.team_b_id then 1
        else 0
      end), 0),
      coalesce(sum(case
        when e.event_type in ('goal', 'penalty_goal') and e.team_id = v_match.team_b_id then 1
        when e.event_type = 'own_goal' and e.team_id = v_match.team_a_id then 1
        else 0
      end), 0)
      into v_score_a, v_score_b
      from public.match_events e
     where e.match_id = p_match_id;

    update public.matches
       set score_a = v_score_a, score_b = v_score_b, updated_at = now()
     where id = p_match_id
    returning * into v_match;

    delete from public.match_statistics where match_id = p_match_id;

    if v_match.team_a_id is not null and v_match.team_b_id is not null then
      insert into public.match_statistics (
        match_id, team_id, tournament_id, goals_for, goals_against,
        own_goals, penalty_goals, yellow_cards, red_cards, substitutions, updated_at
      )
      select
        p_match_id,
        side.id,
        v_match.tournament_id,
        coalesce(sum(case
          when e.event_type in ('goal', 'penalty_goal') and e.team_id = side.id then 1
          when e.event_type = 'own_goal' and e.team_id <> side.id then 1
          else 0
        end), 0),
        coalesce(sum(case
          when e.event_type in ('goal', 'penalty_goal') and e.team_id <> side.id then 1
          when e.event_type = 'own_goal' and e.team_id = side.id then 1
          else 0
        end), 0),
        coalesce(sum(case when e.event_type = 'own_goal' and e.team_id = side.id then 1 else 0 end), 0),
        coalesce(sum(case when e.event_type = 'penalty_goal' and e.team_id = side.id then 1 else 0 end), 0),
        coalesce(sum(case when e.event_type = 'yellow_card' and e.team_id = side.id then 1 else 0 end), 0),
        coalesce(sum(case when e.event_type = 'red_card' and e.team_id = side.id then 1 else 0 end), 0),
        coalesce(sum(case when e.event_type = 'substitution' and e.team_id = side.id then 1 else 0 end), 0),
        now()
      from (values (v_match.team_a_id), (v_match.team_b_id)) as side(id)
      left join public.match_events e on e.match_id = p_match_id
     group by side.id;
    end if;
  end;
$$;

revoke all on function public.require_match_operator() from public;
revoke all on function public.match_state_json(public.matches) from public;
revoke all on function public.match_event_json(public.match_events) from public;
revoke all on function public.validate_match_event(public.matches, text, uuid, uuid, uuid, integer) from public;
revoke all on function public.recalculate_match_state(uuid) from public;

-- ---------------------------------------------------------------------------
-- Clock lifecycle RPC. Expected version prevents lost updates from two tablets.
-- ---------------------------------------------------------------------------

create or replace function public.operate_match_clock(
  p_match_id uuid,
  p_action text,
  p_expected_version integer
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_match public.matches;
    v_action text := lower(trim(coalesce(p_action, '')));
    v_status text;
    v_period text;
    v_seconds integer;
    v_running boolean;
    v_started_at timestamptz;
    v_completed_at timestamptz;
    v_started_at_match timestamptz;
    v_elapsed integer;
    v_audit_action text;
  begin
    v_actor := public.require_match_operator();

    if p_expected_version is null then
      raise exception 'A match version is required. Refresh the control panel and retry.' using errcode = '40001';
    end if;

    select * into v_match from public.matches where id = p_match_id for update;
    if v_match.id is null then
      raise exception 'Match not found.' using errcode = '22023';
    end if;
    if v_match.version <> p_expected_version then
      raise exception 'The match changed while you were editing it. Refresh and try again.' using errcode = '40001';
    end if;

    v_status := v_match.status;
    v_period := v_match.period;
    v_seconds := v_match.clock_seconds;
    v_running := v_match.clock_running;
    v_started_at := v_match.clock_started_at;
    v_completed_at := v_match.completed_at;
    v_started_at_match := v_match.started_at;
    v_elapsed := case
      when v_running and v_started_at is not null
        then greatest(0, floor(extract(epoch from (now() - v_started_at))))::integer
      else 0
    end;

    if v_action = 'start' then
      if v_status <> 'scheduled' or v_period <> 'pre' then
        raise exception 'Only a scheduled match can start.' using errcode = 'P0001';
      end if;
      v_status := 'live';
      v_period := 'first_half';
      v_seconds := 0;
      v_running := true;
      v_started_at := now();
      v_started_at_match := now();
      v_completed_at := null;
      v_audit_action := 'match.clock.start';
    elsif v_action = 'pause' then
      if v_status <> 'live' or v_period not in ('first_half', 'second_half') or not v_running then
        raise exception 'Only a running half can be paused.' using errcode = 'P0001';
      end if;
      v_seconds := v_seconds + v_elapsed;
      v_running := false;
      v_started_at := null;
      v_audit_action := 'match.clock.pause';
    elsif v_action = 'resume' then
      if v_status <> 'live' or v_period not in ('first_half', 'second_half') or v_running then
        raise exception 'Only a paused half can be resumed.' using errcode = 'P0001';
      end if;
      v_running := true;
      v_started_at := now();
      v_audit_action := 'match.clock.resume';
    elsif v_action = 'half_time' then
      if v_status <> 'live' or v_period <> 'first_half' then
        raise exception 'Half-time is only available in the first half.' using errcode = 'P0001';
      end if;
      v_seconds := v_seconds + v_elapsed;
      v_period := 'half_time';
      v_running := false;
      v_started_at := null;
      v_audit_action := 'match.clock.half_time';
    elsif v_action = 'second_half' then
      if v_status <> 'live' or v_period <> 'half_time' then
        raise exception 'Start the second half from half-time.' using errcode = 'P0001';
      end if;
      v_period := 'second_half';
      v_running := true;
      v_started_at := now();
      v_audit_action := 'match.clock.second_half';
    elsif v_action = 'full_time' then
      if v_status <> 'live' or v_period <> 'second_half' then
        raise exception 'Full-time is only available in the second half.' using errcode = 'P0001';
      end if;
      v_seconds := v_seconds + v_elapsed;
      v_period := 'full_time';
      v_status := 'completed';
      v_running := false;
      v_started_at := null;
      v_completed_at := now();
      v_audit_action := 'match.clock.full_time';
    elsif v_action = 'cancel' then
      if v_status not in ('scheduled', 'live') then
        raise exception 'This match cannot be cancelled.' using errcode = 'P0001';
      end if;
      v_seconds := v_seconds + v_elapsed;
      v_period := 'cancelled';
      v_status := 'cancelled';
      v_running := false;
      v_started_at := null;
      v_completed_at := now();
      v_audit_action := 'match.clock.cancel';
    else
      raise exception 'Unknown clock action.' using errcode = '22023';
    end if;

    update public.matches
       set status = v_status,
           period = v_period,
           clock_seconds = v_seconds,
           clock_running = v_running,
           clock_started_at = v_started_at,
           started_at = v_started_at_match,
           completed_at = v_completed_at,
           version = version + 1,
           updated_by = auth.uid(),
           updated_at = now()
     where id = p_match_id;

    if v_action in ('full_time', 'cancel') then
      perform public.recalculate_match_state(p_match_id);
    end if;

    select * into v_match from public.matches where id = p_match_id;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      v_audit_action,
      auth.uid(),
      lower(v_actor.email),
      jsonb_build_object(
        'matchId', v_match.id,
        'title', v_match.title,
        'action', v_action,
        'fromPeriod', p_expected_version,
        'period', v_match.period,
        'clockSeconds', v_match.clock_seconds,
        'version', v_match.version
      )
    );

    return public.match_state_json(v_match);
  end;
$$;

revoke all on function public.operate_match_clock(uuid, text, integer) from public;
grant execute on function public.operate_match_clock(uuid, text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Event recording with idempotency and duplicate protection
-- ---------------------------------------------------------------------------

create or replace function public.record_match_event(
  p_match_id uuid,
  p_event_type text,
  p_team_id uuid,
  p_player_id uuid,
  p_related_player_id uuid,
  p_match_second integer,
  p_note text,
  p_idempotency_key text,
  p_expected_version integer
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_match public.matches;
    v_event public.match_events;
    v_type text;
    v_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  begin
    v_actor := public.require_match_operator();

    if v_key is not null then
      select * into v_event
        from public.match_events
       where operator_id = auth.uid() and idempotency_key = v_key
       limit 1;
      if found then
        if v_event.match_id <> p_match_id then
          raise exception 'That event key was already used for another match.' using errcode = '23505';
        end if;
        select * into v_match from public.matches where id = p_match_id;
        return jsonb_build_object(
          'event', public.match_event_json(v_event),
          'match', public.match_state_json(v_match),
          'replayed', true
        );
      end if;
    end if;

    select * into v_match from public.matches where id = p_match_id for update;
    if v_match.id is null then
      raise exception 'Match not found.' using errcode = '22023';
    end if;
    if p_expected_version is null or v_match.version <> p_expected_version then
      raise exception 'The match changed while you were editing it. Refresh and try again.' using errcode = '40001';
    end if;
    if v_match.status <> 'live' or v_match.period not in ('first_half', 'second_half') then
      raise exception 'Events can only be recorded during a live half.' using errcode = 'P0001';
    end if;

    v_type := public.validate_match_event(
      v_match, p_event_type, p_team_id, p_player_id, p_related_player_id, p_match_second
    );

    begin
      insert into public.match_events (
        match_id, tournament_id, event_type, team_id, player_id, related_player_id,
        match_second, note, operator_id, idempotency_key
      ) values (
        p_match_id, v_match.tournament_id, v_type, p_team_id, p_player_id,
        case when v_type = 'substitution' then p_related_player_id else null end,
        p_match_second, coalesce(trim(p_note), ''), auth.uid(), v_key
      )
      returning * into v_event;
    exception when unique_violation then
      if v_key is not null then
        select * into v_event
          from public.match_events
         where operator_id = auth.uid() and idempotency_key = v_key;
        if found then
          select * into v_match from public.matches where id = p_match_id;
          return jsonb_build_object(
            'event', public.match_event_json(v_event),
            'match', public.match_state_json(v_match),
            'replayed', true
          );
        end if;
      end if;
      raise exception 'An identical event already exists for this match.' using errcode = '23505';
    end;

    perform public.recalculate_match_state(p_match_id);

    update public.matches
       set version = version + 1, updated_by = auth.uid(), updated_at = now()
     where id = p_match_id;
    select * into v_match from public.matches where id = p_match_id;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'match_event.created',
      auth.uid(),
      lower(v_actor.email),
      jsonb_build_object(
        'eventId', v_event.id,
        'matchId', p_match_id,
        'eventType', v_type,
        'teamId', p_team_id,
        'playerId', p_player_id,
        'matchSecond', p_match_second,
        'version', v_match.version
      )
    );

    return jsonb_build_object(
      'event', public.match_event_json(v_event),
      'match', public.match_state_json(v_match),
      'replayed', false
    );
  end;
$$;

revoke all on function public.record_match_event(uuid, text, uuid, uuid, uuid, integer, text, text, integer) from public;
grant execute on function public.record_match_event(uuid, text, uuid, uuid, uuid, integer, text, text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Atomic editing / deletion with full recalculation
-- ---------------------------------------------------------------------------

create or replace function public.edit_match_event(
  p_event_id uuid,
  p_event_type text,
  p_team_id uuid,
  p_player_id uuid,
  p_related_player_id uuid,
  p_match_second integer,
  p_note text,
  p_expected_event_version integer,
  p_expected_match_version integer
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_match_id uuid;
    v_match public.matches;
    v_event public.match_events;
    v_old_event public.match_events;
    v_type text;
  begin
    v_actor := public.require_match_operator();

    select match_id into v_match_id from public.match_events where id = p_event_id;
    if v_match_id is null then
      raise exception 'Event not found.' using errcode = '22023';
    end if;

    select * into v_match from public.matches where id = v_match_id for update;
    select * into v_event from public.match_events where id = p_event_id for update;
    v_old_event := v_event;

    if p_expected_event_version is null or v_event.version <> p_expected_event_version then
      raise exception 'This event changed while you were editing it. Refresh and try again.' using errcode = '40001';
    end if;
    if p_expected_match_version is null or v_match.version <> p_expected_match_version then
      raise exception 'The match changed while you were editing it. Refresh and try again.' using errcode = '40001';
    end if;
    if v_match.status = 'cancelled' then
      raise exception 'Events on a cancelled match cannot be edited.' using errcode = 'P0001';
    end if;

    v_type := public.validate_match_event(
      v_match, p_event_type, p_team_id, p_player_id, p_related_player_id, p_match_second
    );

    if exists (
      select 1 from public.match_events e
       where e.match_id = v_match_id
         and e.id <> p_event_id
         and e.event_type = v_type
         and e.team_id = p_team_id
         and coalesce(e.player_id::text, '') = coalesce(p_player_id::text, '')
         and coalesce(e.related_player_id::text, '') = coalesce(
           case when v_type = 'substitution' then p_related_player_id else null end::text, ''
         )
         and e.match_second = p_match_second
    ) then
      raise exception 'An identical event already exists for this match.' using errcode = '23505';
    end if;

    begin
      update public.match_events
         set event_type = v_type,
             team_id = p_team_id,
             player_id = p_player_id,
             related_player_id = case when v_type = 'substitution' then p_related_player_id else null end,
             match_second = p_match_second,
             note = coalesce(trim(p_note), ''),
             operator_id = auth.uid(),
             version = version + 1,
             updated_at = now()
       where id = p_event_id
      returning * into v_event;
    exception when unique_violation then
      raise exception 'An identical event already exists for this match.' using errcode = '23505';
    end;

    perform public.recalculate_match_state(v_match_id);

    update public.matches
       set version = version + 1, updated_by = auth.uid(), updated_at = now()
     where id = v_match_id;
    select * into v_match from public.matches where id = v_match_id;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'match_event.edited',
      auth.uid(),
      lower(v_actor.email),
      jsonb_build_object(
        'eventId', p_event_id,
        'matchId', v_match_id,
        'from', public.match_event_json(v_old_event),
        'to', public.match_event_json(v_event),
        'scoreA', v_match.score_a,
        'scoreB', v_match.score_b,
        'version', v_match.version
      )
    );

    return jsonb_build_object(
      'event', public.match_event_json(v_event),
      'match', public.match_state_json(v_match)
    );
  end;
$$;

revoke all on function public.edit_match_event(uuid, text, uuid, uuid, uuid, integer, text, integer, integer) from public;
grant execute on function public.edit_match_event(uuid, text, uuid, uuid, uuid, integer, text, integer, integer) to authenticated;

create or replace function public.remove_match_event(
  p_event_id uuid,
  p_expected_event_version integer,
  p_expected_match_version integer,
  p_reason text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_match_id uuid;
    v_match public.matches;
    v_event public.match_events;
  begin
    v_actor := public.require_match_operator();

    select match_id into v_match_id from public.match_events where id = p_event_id;
    if v_match_id is null then
      raise exception 'Event not found.' using errcode = '22023';
    end if;

    select * into v_match from public.matches where id = v_match_id for update;
    select * into v_event from public.match_events where id = p_event_id for update;

    if p_expected_event_version is null or v_event.version <> p_expected_event_version then
      raise exception 'This event changed while you were editing it. Refresh and try again.' using errcode = '40001';
    end if;
    if p_expected_match_version is null or v_match.version <> p_expected_match_version then
      raise exception 'The match changed while you were editing it. Refresh and try again.' using errcode = '40001';
    end if;
    if v_match.status = 'cancelled' then
      raise exception 'Events on a cancelled match cannot be deleted.' using errcode = 'P0001';
    end if;

    delete from public.match_events where id = p_event_id;
    perform public.recalculate_match_state(v_match_id);

    update public.matches
       set version = version + 1, updated_by = auth.uid(), updated_at = now()
     where id = v_match_id;
    select * into v_match from public.matches where id = v_match_id;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'match_event.removed',
      auth.uid(),
      lower(v_actor.email),
      jsonb_build_object(
        'eventId', p_event_id,
        'matchId', v_match_id,
        'event', public.match_event_json(v_event),
        'reason', nullif(trim(coalesce(p_reason, '')), ''),
        'scoreA', v_match.score_a,
        'scoreB', v_match.score_b,
        'version', v_match.version
      )
    );

    return jsonb_build_object(
      'eventId', p_event_id,
      'match', public.match_state_json(v_match)
    );
  end;
$$;

revoke all on function public.remove_match_event(uuid, integer, integer, text) from public;
grant execute on function public.remove_match_event(uuid, integer, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Manual recalculation for recovery; still audited and version-checked
-- ---------------------------------------------------------------------------

create or replace function public.recalculate_match(
  p_match_id uuid,
  p_expected_version integer default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_match public.matches;
  begin
    v_actor := public.require_match_operator();

    select * into v_match from public.matches where id = p_match_id for update;
    if v_match.id is null then
      raise exception 'Match not found.' using errcode = '22023';
    end if;
    if p_expected_version is not null and v_match.version <> p_expected_version then
      raise exception 'The match changed while you were editing it. Refresh and try again.' using errcode = '40001';
    end if;

    perform public.recalculate_match_state(p_match_id);

    update public.matches
       set version = version + 1, updated_by = auth.uid(), updated_at = now()
     where id = p_match_id;
    select * into v_match from public.matches where id = p_match_id;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'match.recalculated',
      auth.uid(),
      lower(v_actor.email),
      jsonb_build_object(
        'matchId', p_match_id,
        'scoreA', v_match.score_a,
        'scoreB', v_match.score_b,
        'version', v_match.version
      )
    );

    return public.match_state_json(v_match);
  end;
$$;

revoke all on function public.recalculate_match(uuid, integer) from public;
grant execute on function public.recalculate_match(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Legacy operate_match now routes lifecycle actions to the clock RPC. Manual
-- score writes are rejected so the event ledger is the only score source.
-- ---------------------------------------------------------------------------

create or replace function public.operate_match(
  p_match_id uuid,
  p_action text,
  p_score_a integer default null,
  p_score_b integer default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_action text := lower(trim(coalesce(p_action, '')));
    v_version integer;
    v_result jsonb;
  begin
    v_actor := public.require_match_operator();

    select version into v_version from public.matches where id = p_match_id;
    if v_version is null then
      raise exception 'Match not found.' using errcode = '22023';
    end if;

    if v_action = 'start' then
      v_result := public.operate_match_clock(p_match_id, 'start', v_version);
    elsif v_action = 'complete' then
      v_result := public.operate_match_clock(p_match_id, 'full_time', v_version);
    elsif v_action = 'cancel' then
      v_result := public.operate_match_clock(p_match_id, 'cancel', v_version);
    else
      raise exception 'Scores are derived from recorded events. Use the live control panel.' using errcode = 'P0001';
    end if;

    return v_result;
  end;
$$;

-- ---------------------------------------------------------------------------
-- Realtime for the ledger and derived stats
-- ---------------------------------------------------------------------------

-- DELETE payloads need every column so the RLS policy and scoped filters can
-- be evaluated against the old row; the primary key alone is not enough.
alter table public.match_events replica identity full;
alter table public.match_statistics replica identity full;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['match_events', 'match_statistics'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end $$;
