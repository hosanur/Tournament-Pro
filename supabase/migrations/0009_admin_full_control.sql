-- Complete admin control for matches, website content and staff accounts.
-- Safe to re-run. Apply after 0008.

-- ---------------------------------------------------------------------------
-- Edit a match's tournament, fixture and team metadata. Scores and clock state
-- still come only from the live-match event ledger.
-- ---------------------------------------------------------------------------

create or replace function public.update_match(
  p_match_id uuid,
  p_tournament_id uuid,
  p_fixture_id uuid,
  p_title text,
  p_team_a text,
  p_team_b text,
  p_team_a_id uuid,
  p_team_b_id uuid
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_match public.matches;
    v_fixture public.fixtures;
  begin
    if auth.uid() is null then
      raise exception 'You must be signed in.' using errcode = '42501';
    end if;

    select * into v_actor from public.users where uid = auth.uid();
    if not found or v_actor.status <> 'active' or not public.has_permission('fixtures.manage') then
      raise exception 'You do not have permission to manage matches.' using errcode = '42501';
    end if;

    select * into v_match from public.matches where id = p_match_id for update;
    if not found then
      raise exception 'Match not found.' using errcode = '23503';
    end if;

    if p_tournament_id is null then
      raise exception 'A tournament is required.' using errcode = '23514';
    end if;
    if nullif(trim(coalesce(p_title, '')), '') is null then
      raise exception 'A match title is required.' using errcode = '23514';
    end if;
    if nullif(trim(coalesce(p_team_a, '')), '') is null or nullif(trim(coalesce(p_team_b, '')), '') is null then
      raise exception 'Both team names are required.' using errcode = '23514';
    end if;

    if v_match.status = 'live' and (
      p_tournament_id is distinct from v_match.tournament_id
      or p_fixture_id is distinct from v_match.fixture_id
      or p_team_a_id is distinct from v_match.team_a_id
      or p_team_b_id is distinct from v_match.team_b_id
    ) then
      raise exception 'Stop the live match before changing its tournament, fixture or teams.' using errcode = '23514';
    end if;

    if exists (select 1 from public.match_events where match_id = p_match_id)
       and (
         p_tournament_id is distinct from v_match.tournament_id
         or p_fixture_id is distinct from v_match.fixture_id
         or p_team_a_id is distinct from v_match.team_a_id
         or p_team_b_id is distinct from v_match.team_b_id
       ) then
      raise exception 'This match already has events. Delete the events before changing its tournament, fixture or teams.' using errcode = '23514';
    end if;

    if p_fixture_id is not null then
      select * into v_fixture from public.fixtures where id = p_fixture_id;
      if not found or v_fixture.tournament_id <> p_tournament_id then
        raise exception 'The linked fixture must belong to the selected tournament.' using errcode = '23514';
      end if;
    end if;

    if p_team_a_id is not null and not exists (
      select 1 from public.teams where id = p_team_a_id and tournament_id = p_tournament_id
    ) then
      raise exception 'Team A must belong to the selected tournament.' using errcode = '23514';
    end if;

    if p_team_b_id is not null and not exists (
      select 1 from public.teams where id = p_team_b_id and tournament_id = p_tournament_id
    ) then
      raise exception 'Team B must belong to the selected tournament.' using errcode = '23514';
    end if;

    update public.matches
       set tournament_id = p_tournament_id,
           fixture_id = p_fixture_id,
           title = trim(p_title),
           team_a = trim(p_team_a),
           team_b = trim(p_team_b),
           team_a_id = p_team_a_id,
           team_b_id = p_team_b_id,
           updated_at = now(),
           updated_by = auth.uid()
     where id = p_match_id
    returning * into v_match;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'matches.update',
      auth.uid(),
      coalesce(lower(v_actor.email), ''),
      jsonb_build_object(
        'id', v_match.id,
        'title', v_match.title,
        'tournament_id', v_match.tournament_id,
        'fixture_id', v_match.fixture_id,
        'team_a', v_match.team_a,
        'team_b', v_match.team_b
      )
    );

    return jsonb_build_object(
      'id', v_match.id,
      'title', v_match.title,
      'tournamentId', v_match.tournament_id,
      'fixtureId', v_match.fixture_id,
      'teamA', v_match.team_a,
      'teamB', v_match.team_b
    );
  end;
$$;

revoke all on function public.update_match(uuid, uuid, uuid, text, text, text, uuid, uuid) from public;
grant execute on function public.update_match(uuid, uuid, uuid, text, text, text, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Delete a match and its event ledger. Fixtures are kept.
-- ---------------------------------------------------------------------------

create or replace function public.delete_match(p_match_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_match public.matches;
    v_event_count integer := 0;
  begin
    if auth.uid() is null then
      raise exception 'You must be signed in.' using errcode = '42501';
    end if;

    select * into v_actor from public.users where uid = auth.uid();
    if not found or v_actor.status <> 'active' or not public.has_permission('fixtures.manage') then
      raise exception 'You do not have permission to manage matches.' using errcode = '42501';
    end if;

    select * into v_match from public.matches where id = p_match_id for update;
    if not found then
      raise exception 'Match not found.' using errcode = '23503';
    end if;

    select count(*) into v_event_count from public.match_events where match_id = p_match_id;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'matches.delete',
      auth.uid(),
      coalesce(lower(v_actor.email), ''),
      jsonb_build_object(
        'id', v_match.id,
        'title', v_match.title,
        'tournament_id', v_match.tournament_id,
        'status', v_match.status,
        'event_count', v_event_count
      )
    );

    delete from public.matches where id = p_match_id;

    return jsonb_build_object(
      'id', v_match.id,
      'title', v_match.title,
      'deletedEvents', v_event_count
    );
  end;
$$;

revoke all on function public.delete_match(uuid) from public;
grant execute on function public.delete_match(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Delete a website content block.
-- ---------------------------------------------------------------------------

create or replace function public.delete_site_content(p_key text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_row public.site_content;
  begin
    if auth.uid() is null then
      raise exception 'You must be signed in.' using errcode = '42501';
    end if;

    select * into v_actor from public.users where uid = auth.uid();
    if not found or v_actor.status <> 'active' or not public.has_permission('content.manage') then
      raise exception 'You do not have permission to edit website content.' using errcode = '42501';
    end if;

    if p_key is null or length(trim(p_key)) = 0 then
      raise exception 'A content key is required.' using errcode = '22023';
    end if;

    select * into v_row from public.site_content where key = trim(p_key) for update;
    if not found then
      raise exception 'Content block not found.' using errcode = '23503';
    end if;

    delete from public.site_content where key = v_row.key;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'content.deleted',
      auth.uid(),
      coalesce(lower(v_actor.email), ''),
      jsonb_build_object('key', v_row.key, 'label', v_row.label)
    );

    return jsonb_build_object('key', v_row.key, 'label', v_row.label);
  end;
$$;

revoke all on function public.delete_site_content(text) from public;
grant execute on function public.delete_site_content(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Permanently delete a staff account, including its Supabase Auth identity.
-- The designated approver, the current user and the last active Super Admin
-- are protected.
-- ---------------------------------------------------------------------------

create or replace function public.delete_user_account(p_uid uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_target public.users;
    v_active_supers integer := 0;
  begin
    if auth.uid() is null then
      raise exception 'You must be signed in.' using errcode = '42501';
    end if;

    select * into v_actor from public.users where uid = auth.uid();
    if not found
       or v_actor.status <> 'active'
       or v_actor.role <> 'super_admin'
       or not public.has_permission('users.manage') then
      raise exception 'You do not have permission to delete accounts.' using errcode = '42501';
    end if;

    if p_uid is null then
      raise exception 'A user id is required.' using errcode = '22023';
    end if;
    if p_uid = auth.uid() then
      raise exception 'You cannot delete your own account.' using errcode = '42501';
    end if;

    select * into v_target from public.users where uid = p_uid for update;
    if not found then
      raise exception 'User not found.' using errcode = '23503';
    end if;

    if lower(coalesce(v_target.email, '')) = 'hossenahmedjony@gmail.com' then
      raise exception 'The designated approver account cannot be deleted.' using errcode = '42501';
    end if;

    if v_target.role = 'super_admin' and v_target.status = 'active' then
      select count(*) into v_active_supers
        from public.users
       where role = 'super_admin' and status = 'active';
      if v_active_supers <= 1 then
        raise exception 'The last active Super Admin cannot be deleted.' using errcode = '42501';
      end if;
    end if;

    insert into public.audit_logs (action, actor_uid, actor_email, target_uid, metadata)
    values (
      'user.deleted',
      auth.uid(),
      coalesce(lower(v_actor.email), ''),
      p_uid,
      jsonb_build_object('email', v_target.email, 'role', v_target.role, 'status', v_target.status)
    );

    delete from auth.users where id = p_uid;
    if not found then
      delete from public.users where uid = p_uid;
    end if;

    return jsonb_build_object('uid', p_uid, 'email', v_target.email);
  end;
$$;

revoke all on function public.delete_user_account(uuid) from public;
grant execute on function public.delete_user_account(uuid) to authenticated;
