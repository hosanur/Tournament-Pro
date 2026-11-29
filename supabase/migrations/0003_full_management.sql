-- Complete tournament management: teams, players/captains, announcements and site content.
-- Safe to re-run. Apply after 0001_initial.sql and 0002_live_matches.sql.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name text not null,
  slug text not null default '',
  description text not null default '',
  logo_url text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  display_name text not null,
  jersey_number integer,
  position text not null default '',
  is_captain boolean not null default false,
  photo_url text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid references public.tournaments(id) on delete cascade,
  title text not null,
  body text not null default '',
  pinned boolean not null default false,
  published boolean not null default false,
  published_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_content (
  key text primary key,
  label text not null default '',
  value text not null default '',
  is_public boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- Link matches to managed teams while preserving the text display cache.
alter table public.matches add column if not exists team_a_id uuid references public.teams(id) on delete set null;
alter table public.matches add column if not exists team_b_id uuid references public.teams(id) on delete set null;

-- System/cascade actions may audit with no signed-in actor.
alter table public.audit_logs alter column actor_uid drop not null;

create index if not exists teams_tournament_id_idx on public.teams (tournament_id);
create index if not exists teams_created_at_idx on public.teams (created_at desc);
create index if not exists players_team_id_idx on public.players (team_id);
create index if not exists players_tournament_id_idx on public.players (tournament_id);
create unique index if not exists players_one_captain_per_team on public.players (team_id) where is_captain;
create unique index if not exists players_jersey_per_team on public.players (team_id, jersey_number) where jersey_number is not null;
create index if not exists announcements_created_at_idx on public.announcements (created_at desc);
create index if not exists announcements_tournament_id_idx on public.announcements (tournament_id);

-- ---------------------------------------------------------------------------
-- Defaults (seeded before audit triggers so bootstrap stays clean)
-- ---------------------------------------------------------------------------

insert into public.site_content (key, label, value, is_public) values
  ('hero_title', 'Homepage headline', 'Run every match with total clarity.', true),
  ('hero_subtitle', 'Homepage description', 'Tournament Pro gives your team one calm, secure place to plan fixtures, operate live matches and share results with the world.', true),
  ('about_title', 'About page headline', 'Built for the whole team', true),
  ('about_body', 'About page description', 'From the first fixture draft to the final whistle, every role has the right tools and the right boundaries.', true),
  ('footer_note', 'Footer note', 'Secure · Realtime · Role-based', true),
  ('welcome_banner', 'Welcome banner', 'Follow every tournament, fixture and live score — no account needed.', true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Permission helpers (super admin is unconditional; new keys are acknowledged)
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

  -- Super Admin always has full control of the platform.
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
      'invitations.view', 'settings.view'
    );
  elsif v_role = 'fixture_manager' then
    return p_permission in (
      'admin.access', 'tournaments.view', 'fixtures.view', 'fixtures.manage',
      'matches.view', 'teams.view', 'players.view', 'announcements.view', 'settings.view'
    );
  elsif v_role = 'match_operator' then
    return p_permission in (
      'admin.access', 'tournaments.view', 'fixtures.view', 'matches.view',
      'matches.operate', 'teams.view', 'players.view', 'announcements.view'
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
    'settings.view', 'settings.manage', 'audit.view'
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
-- Public visibility helpers
-- ---------------------------------------------------------------------------

create or replace function public.team_is_public(p_team_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.teams t
    join public.tournaments tr on tr.id = t.tournament_id
    where t.id = p_team_id and tr.visibility = 'public'
  );
$$;

revoke all on function public.team_is_public(uuid) from public;
grant execute on function public.team_is_public(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.teams enable row level security;
alter table public.players enable row level security;
alter table public.announcements enable row level security;
alter table public.site_content enable row level security;

drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams
  for select using (public.tournament_is_public(tournament_id) or public.has_permission('teams.view'));

drop policy if exists teams_insert on public.teams;
create policy teams_insert on public.teams
  for insert with check (public.has_permission('teams.manage'));

drop policy if exists teams_update on public.teams;
create policy teams_update on public.teams
  for update using (public.has_permission('teams.manage'))
  with check (public.has_permission('teams.manage'));

drop policy if exists teams_delete on public.teams;
create policy teams_delete on public.teams
  for delete using (public.has_permission('teams.manage'));

drop policy if exists players_select on public.players;
create policy players_select on public.players
  for select using (public.team_is_public(team_id) or public.has_permission('players.view'));

drop policy if exists players_insert on public.players;
create policy players_insert on public.players
  for insert with check (public.has_permission('players.manage'));

drop policy if exists players_update on public.players;
create policy players_update on public.players
  for update using (public.has_permission('players.manage'))
  with check (public.has_permission('players.manage'));

drop policy if exists players_delete on public.players;
create policy players_delete on public.players
  for delete using (public.has_permission('players.manage'));

drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements
  for select using (
    (published and (tournament_id is null or public.tournament_is_public(tournament_id)))
    or public.has_permission('announcements.view')
  );

drop policy if exists announcements_insert on public.announcements;
create policy announcements_insert on public.announcements
  for insert with check (public.has_permission('announcements.manage'));

drop policy if exists announcements_update on public.announcements;
create policy announcements_update on public.announcements
  for update using (public.has_permission('announcements.manage'))
  with check (public.has_permission('announcements.manage'));

drop policy if exists announcements_delete on public.announcements;
create policy announcements_delete on public.announcements
  for delete using (public.has_permission('announcements.manage'));

drop policy if exists site_content_select on public.site_content;
create policy site_content_select on public.site_content
  for select using (is_public or public.has_permission('content.view'));

grant select on public.teams, public.players, public.announcements, public.site_content to anon, authenticated;
grant insert, update, delete on public.teams, public.players, public.announcements to authenticated;

-- ---------------------------------------------------------------------------
-- Privileged RPCs
-- ---------------------------------------------------------------------------

create or replace function public.set_team_captain(p_player_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_player public.players;
  begin
    select * into v_actor from public.users where uid = auth.uid();
    if not found or v_actor.status <> 'active' or not public.has_permission('players.manage') then
      raise exception 'You do not have permission to manage players.' using errcode = '42501';
    end if;

    select * into v_player from public.players where id = p_player_id for update;
    if v_player.id is null then
      raise exception 'Player not found.' using errcode = '22023';
    end if;

    update public.players
       set is_captain = false, updated_at = now()
     where team_id = v_player.team_id and is_captain and id <> p_player_id;

    update public.players
       set is_captain = true, updated_at = now()
     where id = p_player_id;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'player.captain_set', auth.uid(), lower(v_actor.email),
      jsonb_build_object('playerId', p_player_id, 'teamId', v_player.team_id, 'name', v_player.display_name)
    );

    return jsonb_build_object('playerId', p_player_id, 'teamId', v_player.team_id);
  end;
$$;

create or replace function public.update_site_content(
  p_key text,
  p_value text,
  p_label text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_label text;
  begin
    select * into v_actor from public.users where uid = auth.uid();
    if not found or v_actor.status <> 'active' or not public.has_permission('content.manage') then
      raise exception 'You do not have permission to edit website content.' using errcode = '42501';
    end if;
    if p_key is null or length(trim(p_key)) = 0 then
      raise exception 'A content key is required.' using errcode = '22023';
    end if;

    v_label := nullif(trim(coalesce(p_label, '')), '');

    insert into public.site_content (key, label, value, updated_at, updated_by)
    values (p_key, coalesce(v_label, p_key), coalesce(p_value, ''), now(), auth.uid())
    on conflict (key) do update
       set label = coalesce(excluded.label, public.site_content.label),
           value = excluded.value,
           updated_at = now(),
           updated_by = auth.uid();

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'content.updated', auth.uid(), lower(v_actor.email),
      jsonb_build_object('key', p_key, 'label', v_label)
    );

    return jsonb_build_object('key', p_key, 'value', coalesce(p_value, ''));
  end;
$$;

revoke all on function public.set_team_captain(uuid) from public;
revoke all on function public.update_site_content(text, text, text) from public;
grant execute on function public.set_team_captain(uuid) to authenticated;
grant execute on function public.update_site_content(text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Keep match display names in sync with managed teams
-- ---------------------------------------------------------------------------

create or replace function public.sync_match_team_names()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if new.team_a_id is not null and (tg_op = 'INSERT' or new.team_a_id is distinct from old.team_a_id) then
    select name into new.team_a from public.teams where id = new.team_a_id;
  end if;
  if new.team_b_id is not null and (tg_op = 'INSERT' or new.team_b_id is distinct from old.team_b_id) then
    select name into new.team_b from public.teams where id = new.team_b_id;
  end if;
  return new;
end;
$$;

drop trigger if exists sync_match_team_names on public.matches;
create trigger sync_match_team_names
  before insert or update of team_a_id, team_b_id on public.matches
  for each row execute function public.sync_match_team_names();

create or replace function public.sync_team_name_to_matches()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  update public.matches set team_a = new.name, updated_at = now() where team_a_id = new.id;
  update public.matches set team_b = new.name, updated_at = now() where team_b_id = new.id;
  return new;
end;
$$;

drop trigger if exists sync_team_name_to_matches on public.teams;
create trigger sync_team_name_to_matches
  after update of name on public.teams
  for each row execute function public.sync_team_name_to_matches();

-- ---------------------------------------------------------------------------
-- Audit managed records
-- ---------------------------------------------------------------------------

create or replace function public.audit_managed_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor_email text;
    v_row jsonb;
  begin
    if tg_op = 'DELETE' then
      v_row := to_jsonb(old);
    else
      v_row := to_jsonb(new);
    end if;

    select lower(email) into v_actor_email from public.users where uid = auth.uid();

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      tg_table_name || '.' || lower(tg_op),
      auth.uid(),
      coalesce(v_actor_email, ''),
      jsonb_build_object(
        'table', tg_table_name,
        'id', coalesce(v_row ->> 'id', v_row ->> 'key', ''),
        'name', coalesce(v_row ->> 'name', v_row ->> 'title', v_row ->> 'display_name', '')
      )
    );

    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end;
$$;

drop trigger if exists teams_audit on public.teams;
create trigger teams_audit after insert or update or delete on public.teams
  for each row execute function public.audit_managed_change();

drop trigger if exists players_audit on public.players;
create trigger players_audit after insert or update or delete on public.players
  for each row execute function public.audit_managed_change();

drop trigger if exists announcements_audit on public.announcements;
create trigger announcements_audit after insert or update or delete on public.announcements
  for each row execute function public.audit_managed_change();

-- ---------------------------------------------------------------------------
-- Realtime for every user-facing table
-- ---------------------------------------------------------------------------

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'users', 'tournaments', 'fixtures', 'matches', 'invitations', 'audit_logs',
    'teams', 'players', 'announcements', 'site_content'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end $$;
