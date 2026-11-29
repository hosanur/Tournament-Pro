-- Full fixture management: edit every manual field and delete a fixture.
-- Safe to re-run. Apply after 0007.

-- ---------------------------------------------------------------------------
-- Edit a fixture (title, stage, time and venue) with the existing overlap guard
-- ---------------------------------------------------------------------------

create or replace function public.update_fixture(
  p_fixture_id uuid,
  p_title text,
  p_stage text,
  p_scheduled_at timestamptz,
  p_venue text
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_fixture public.fixtures;
  begin
    if auth.uid() is null then
      raise exception 'You must be signed in.' using errcode = '42501';
    end if;

    select * into v_actor from public.users where uid = auth.uid();
    if not found or v_actor.status <> 'active' or not public.has_permission('fixtures.manage') then
      raise exception 'You do not have permission to manage fixtures.' using errcode = '42501';
    end if;

    select * into v_fixture from public.fixtures where id = p_fixture_id for update;
    if not found then
      raise exception 'Fixture not found.' using errcode = '23503';
    end if;

    if nullif(trim(coalesce(p_title, '')), '') is null then
      raise exception 'A fixture title is required.' using errcode = '23514';
    end if;

    if p_scheduled_at is null then
      raise exception 'A scheduled time is required.' using errcode = '23514';
    end if;

    update public.fixtures
       set title = trim(p_title),
           stage = coalesce(trim(p_stage), ''),
           scheduled_at = p_scheduled_at,
           venue = coalesce(trim(p_venue), ''),
           updated_at = now()
     where id = p_fixture_id
    returning * into v_fixture;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'fixtures.update',
      auth.uid(),
      coalesce(lower(v_actor.email), ''),
      jsonb_build_object(
        'id', v_fixture.id,
        'title', v_fixture.title,
        'stage', v_fixture.stage,
        'scheduled_at', v_fixture.scheduled_at,
        'venue', v_fixture.venue
      )
    );

    return jsonb_build_object(
      'id', v_fixture.id,
      'title', v_fixture.title,
      'stage', v_fixture.stage,
      'scheduledAt', v_fixture.scheduled_at,
      'venue', v_fixture.venue
    );
  end;
$$;

revoke all on function public.update_fixture(uuid, text, text, timestamptz, text) from public;
grant execute on function public.update_fixture(uuid, text, text, timestamptz, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Delete a fixture. Linked matches keep their history; fixture_id becomes null.
-- ---------------------------------------------------------------------------

create or replace function public.delete_fixture(p_fixture_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
  declare
    v_actor public.users;
    v_fixture public.fixtures;
  begin
    if auth.uid() is null then
      raise exception 'You must be signed in.' using errcode = '42501';
    end if;

    select * into v_actor from public.users where uid = auth.uid();
    if not found or v_actor.status <> 'active' or not public.has_permission('fixtures.manage') then
      raise exception 'You do not have permission to manage fixtures.' using errcode = '42501';
    end if;

    select * into v_fixture from public.fixtures where id = p_fixture_id for update;
    if not found then
      raise exception 'Fixture not found.' using errcode = '23503';
    end if;

    delete from public.fixtures where id = p_fixture_id;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      'fixtures.delete',
      auth.uid(),
      coalesce(lower(v_actor.email), ''),
      jsonb_build_object(
        'id', v_fixture.id,
        'title', v_fixture.title,
        'tournament_id', v_fixture.tournament_id,
        'status', v_fixture.status
      )
    );

    return jsonb_build_object('id', v_fixture.id, 'title', v_fixture.title);
  end;
$$;

revoke all on function public.delete_fixture(uuid) from public;
grant execute on function public.delete_fixture(uuid) to authenticated;
