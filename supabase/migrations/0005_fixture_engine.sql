-- Configurable fixture engine: formats, draw storage, safe publishing and rescheduling.
-- Safe to re-run. Apply after 0004_team_logos.sql.

-- ---------------------------------------------------------------------------
-- Fixture metadata
-- ---------------------------------------------------------------------------

alter table public.fixtures
  add column if not exists team_a_id uuid references public.teams(id) on delete set null,
  add column if not exists team_b_id uuid references public.teams(id) on delete set null,
  add column if not exists group_label text not null default '',
  add column if not exists round_number integer not null default 0,
  add column if not exists bracket_position integer,
  add column if not exists plan_key text,
  add column if not exists match_minutes integer not null default 90;

do $$
begin
  alter table public.fixtures
    add constraint fixtures_match_minutes_check check (match_minutes between 30 and 180);
exception
  when duplicate_object then null;
end $$;

create table if not exists public.fixture_configs (
  tournament_id uuid primary key references public.tournaments(id) on delete cascade,
  format text not null default 'league'
    check (format in ('league', 'groups', 'groups_knockout', 'knockout')),
  group_size integer not null default 4 check (group_size between 2 and 16),
  legs integer not null default 1 check (legs in (1, 2)),
  qualifiers_per_group integer not null default 2 check (qualifiers_per_group between 1 and 16),
  match_minutes integer not null default 90 check (match_minutes between 30 and 180),
  slots_per_day integer not null default 4 check (slots_per_day between 1 and 12),
  start_time timestamptz,
  venue text not null default '',
  draw_seed text not null default 'tournament-pro',
  assignments jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- ---------------------------------------------------------------------------
-- Indexes: schedule lookups, duplicate prevention and replay protection
-- ---------------------------------------------------------------------------

create index if not exists fixtures_team_a_idx on public.fixtures (team_a_id);
create index if not exists fixtures_team_b_idx on public.fixtures (team_b_id);
create index if not exists fixtures_tournament_round_idx on public.fixtures (tournament_id, stage, round_number);

create unique index if not exists fixtures_unique_plan_key
  on public.fixtures (tournament_id, plan_key)
  where plan_key is not null;

create unique index if not exists fixtures_unique_pair
  on public.fixtures (
    tournament_id,
    stage,
    round_number,
    least(team_a_id::text, team_b_id::text),
    greatest(team_a_id::text, team_b_id::text)
  )
  where team_a_id is not null and team_b_id is not null;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.fixture_configs enable row level security;

drop policy if exists fixture_configs_select on public.fixture_configs;
create policy fixture_configs_select on public.fixture_configs
  for select using (public.has_permission('fixtures.view'));

drop policy if exists fixture_configs_insert on public.fixture_configs;
create policy fixture_configs_insert on public.fixture_configs
  for insert with check (public.has_permission('fixtures.manage'));

drop policy if exists fixture_configs_update on public.fixture_configs;
create policy fixture_configs_update on public.fixture_configs
  for update using (public.has_permission('fixtures.manage'))
  with check (public.has_permission('fixtures.manage'));

drop policy if exists fixture_configs_delete on public.fixture_configs;
create policy fixture_configs_delete on public.fixture_configs
  for delete using (public.has_permission('fixtures.manage'));

grant select on public.fixture_configs to anon, authenticated;
grant insert, update, delete on public.fixture_configs to authenticated;

-- ---------------------------------------------------------------------------
-- Server-side schedule guard: same team cannot play overlapping fixtures
-- ---------------------------------------------------------------------------

create or replace function public.enforce_fixture_schedule()
returns trigger
language plpgsql
set search_path = public
as $$
  declare
    v_other record;
    v_duration integer;
  begin
    if new.team_a_id is null or new.team_b_id is null or new.team_a_id = new.team_b_id then
      return new;
    end if;

    v_duration := coalesce(new.match_minutes, 90);

    select f.title into v_other
    from public.fixtures f
    where f.id <> new.id
      and (
        f.team_a_id in (new.team_a_id, new.team_b_id)
        or f.team_b_id in (new.team_a_id, new.team_b_id)
      )
      and tstzrange(
            f.scheduled_at,
            f.scheduled_at + ((coalesce(f.match_minutes, 90)) || ' minutes')::interval,
            '[)'
          )
          && tstzrange(
            new.scheduled_at,
            new.scheduled_at + (v_duration || ' minutes')::interval,
            '[)'
          )
    limit 1;

    if found then
      raise exception 'Scheduling conflict: "%" overlaps with the published fixture "%".', new.title, v_other.title
        using errcode = '23514';
    end if;

    return new;
  end;
$$;

drop trigger if exists enforce_fixture_schedule on public.fixtures;
create trigger enforce_fixture_schedule
  before insert or update of scheduled_at, team_a_id, team_b_id, match_minutes
  on public.fixtures
  for each row execute function public.enforce_fixture_schedule();

-- ---------------------------------------------------------------------------
-- Publish a complete preview as fixtures + ready-to-operate matches
-- ---------------------------------------------------------------------------

create or replace function public.publish_fixture_plan(
  p_tournament_id uuid,
  p_plan_key text,
  p_config jsonb,
  p_fixtures jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
  declare
    v_actor public.users;
    v_item jsonb;
    v_team_a uuid;
    v_team_b uuid;
    v_scheduled_at timestamptz;
    v_fixture_id uuid;
    v_fixture_count integer := 0;
    v_match_count integer := 0;
    v_format text := coalesce(p_config ->> 'format', 'league');
  begin
    select * into v_actor from public.users where uid = auth.uid();
    if not found or v_actor.status <> 'active' or not public.has_permission('fixtures.manage') then
      raise exception 'You do not have permission to publish fixtures.' using errcode = '42501';
    end if;

    if not exists (select 1 from public.tournaments where id = p_tournament_id) then
      raise exception 'Tournament not found.' using errcode = '23503';
    end if;

    if v_format not in ('league', 'groups', 'groups_knockout', 'knockout') then
      raise exception 'Unsupported fixture format.' using errcode = '23514';
    end if;

    if p_plan_key is null or length(trim(p_plan_key)) < 3 then
      raise exception 'A plan key is required.' using errcode = '23514';
    end if;

    insert into public.fixture_configs (
      tournament_id, format, group_size, legs, qualifiers_per_group,
      match_minutes, slots_per_day, start_time, venue, draw_seed,
      assignments, updated_at, updated_by
    )
    values (
      p_tournament_id,
      v_format,
      coalesce((p_config ->> 'groupSize')::integer, 4),
      coalesce((p_config ->> 'legs')::integer, 1),
      coalesce((p_config ->> 'qualifiersPerGroup')::integer, 2),
      coalesce((p_config ->> 'matchMinutes')::integer, 90),
      coalesce((p_config ->> 'slotsPerDay')::integer, 4),
      nullif(p_config ->> 'startTime', '')::timestamptz,
      coalesce(p_config ->> 'venue', ''),
      coalesce(nullif(p_config ->> 'drawSeed', ''), 'tournament-pro'),
      coalesce(p_config -> 'assignments', '{}'::jsonb),
      now(),
      auth.uid()
    )
    on conflict (tournament_id) do update
    set format = excluded.format,
        group_size = excluded.group_size,
        legs = excluded.legs,
        qualifiers_per_group = excluded.qualifiers_per_group,
        match_minutes = excluded.match_minutes,
        slots_per_day = excluded.slots_per_day,
        start_time = excluded.start_time,
        venue = excluded.venue,
        draw_seed = excluded.draw_seed,
        assignments = excluded.assignments,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;

    if jsonb_typeof(p_fixtures) <> 'array' then
      raise exception 'Fixture preview must be a list.' using errcode = '23514';
    end if;

    for v_item in select value from jsonb_array_elements(p_fixtures) loop
      v_team_a := nullif(v_item ->> 'teamAId', '')::uuid;
      v_team_b := nullif(v_item ->> 'teamBId', '')::uuid;
      v_scheduled_at := (v_item ->> 'scheduledAt')::timestamptz;

      if v_team_a is null or v_team_b is null or v_team_a = v_team_b then
        raise exception 'Fixture "%" does not have two different teams.', coalesce(v_item ->> 'title', 'unknown')
          using errcode = '23514';
      end if;

      if not exists (select 1 from public.teams where id = v_team_a and tournament_id = p_tournament_id)
         or not exists (select 1 from public.teams where id = v_team_b and tournament_id = p_tournament_id) then
        raise exception 'Fixture "%" contains a team from another tournament.', coalesce(v_item ->> 'title', 'unknown')
          using errcode = '23514';
      end if;

      if v_scheduled_at is null then
        raise exception 'Fixture "%" has no valid scheduled time.', coalesce(v_item ->> 'title', 'unknown')
          using errcode = '23514';
      end if;

      if exists (
        select 1 from public.fixtures
        where tournament_id = p_tournament_id and plan_key = p_plan_key || ':' || (v_item ->> 'key')
      ) then
        raise exception 'Fixture "%" was already published. Generate a new preview first.', coalesce(v_item ->> 'title', 'unknown')
          using errcode = '23505';
      end if;

      insert into public.fixtures (
        tournament_id, title, stage, scheduled_at, venue, status,
        team_a_id, team_b_id, group_label, round_number, bracket_position,
        plan_key, match_minutes
      )
      values (
        p_tournament_id,
        coalesce(v_item ->> 'title', 'Fixture'),
        coalesce(v_item ->> 'stage', ''),
        v_scheduled_at,
        coalesce(v_item ->> 'venue', ''),
        'scheduled',
        v_team_a,
        v_team_b,
        coalesce(v_item ->> 'groupLabel', ''),
        coalesce((v_item ->> 'roundNumber')::integer, 0),
        nullif(v_item ->> 'bracketPosition', '')::integer,
        p_plan_key || ':' || (v_item ->> 'key'),
        coalesce((v_item ->> 'matchMinutes')::integer, 90)
      )
      returning id into v_fixture_id;

      insert into public.matches (
        tournament_id, fixture_id, title, status,
        team_a, team_b, team_a_id, team_b_id
      )
      values (
        p_tournament_id,
        v_fixture_id,
        coalesce(v_item ->> 'title', 'Fixture'),
        'scheduled',
        coalesce(v_item ->> 'teamA', ''),
        coalesce(v_item ->> 'teamB', ''),
        v_team_a,
        v_team_b
      );

      v_fixture_count := v_fixture_count + 1;
      v_match_count := v_match_count + 1;
    end loop;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'fixtures.publish_plan',
      auth.uid(),
      coalesce(lower(v_actor.email), ''),
      jsonb_build_object(
        'tournament_id', p_tournament_id,
        'plan_key', p_plan_key,
        'format', v_format,
        'fixtures', v_fixture_count,
        'matches', v_match_count
      )
    );

    return jsonb_build_object(
      'fixtures', v_fixture_count,
      'matches', v_match_count,
      'planKey', p_plan_key
    );
  end;
$$;

revoke all on function public.publish_fixture_plan(uuid, text, jsonb, jsonb) from public;
grant execute on function public.publish_fixture_plan(uuid, text, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Manual rescheduling with the same server-side overlap guard
-- ---------------------------------------------------------------------------

create or replace function public.reschedule_fixture(
  p_fixture_id uuid,
  p_scheduled_at timestamptz,
  p_venue text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
  declare
    v_actor public.users;
    v_fixture public.fixtures;
  begin
    select * into v_actor from public.users where uid = auth.uid();
    if not found or v_actor.status <> 'active' or not public.has_permission('fixtures.manage') then
      raise exception 'You do not have permission to reschedule fixtures.' using errcode = '42501';
    end if;

    select * into v_fixture from public.fixtures where id = p_fixture_id;
    if not found then
      raise exception 'Fixture not found.' using errcode = '23503';
    end if;

    if p_scheduled_at is null then
      raise exception 'A scheduled time is required.' using errcode = '23514';
    end if;

    update public.fixtures
    set scheduled_at = p_scheduled_at,
        venue = coalesce(trim(p_venue), ''),
        updated_at = now()
    where id = p_fixture_id
    returning * into v_fixture;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'fixtures.reschedule',
      auth.uid(),
      coalesce(lower(v_actor.email), ''),
      jsonb_build_object(
        'id', v_fixture.id,
        'title', v_fixture.title,
        'scheduled_at', v_fixture.scheduled_at,
        'venue', v_fixture.venue
      )
    );

    return jsonb_build_object(
      'id', v_fixture.id,
      'scheduledAt', v_fixture.scheduled_at,
      'venue', v_fixture.venue
    );
  end;
$$;

revoke all on function public.reschedule_fixture(uuid, timestamptz, text) from public;
grant execute on function public.reschedule_fixture(uuid, timestamptz, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'fixture_configs'
  ) then
    alter publication supabase_realtime add table public.fixture_configs;
  end if;
end $$;
