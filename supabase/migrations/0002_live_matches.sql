-- Live match operations: timestamps + one atomic, audited RPC for score/status changes.
-- Safe to re-run. Apply after 0001_initial.sql.

alter table public.matches add column if not exists started_at timestamptz;
alter table public.matches add column if not exists completed_at timestamptz;

create or replace function public.operate_match(
  p_match_id uuid,
  p_action text,
  p_score_a integer default null,
  p_score_b integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
  declare
    v_actor public.users;
    v_match public.matches;
    v_action text := lower(coalesce(p_action, ''));
    v_from text;
    v_to text;
    v_score_a integer;
    v_score_b integer;
    v_audit_action text;
  begin
    select * into v_actor from public.users where uid = auth.uid();
    if not found or v_actor.status <> 'active' or not public.has_permission('matches.operate') then
      raise exception 'You do not have permission to operate matches.' using errcode = '42501';
    end if;

    select * into v_match from public.matches where id = p_match_id for update;
    if v_match.id is null then
      raise exception 'Match not found.' using errcode = '22023';
    end if;

    v_from := v_match.status;
    v_score_a := coalesce(p_score_a, v_match.score_a);
    v_score_b := coalesce(p_score_b, v_match.score_b);

    if v_score_a is not null and v_score_a < 0 then
      raise exception 'Scores cannot be negative.' using errcode = '22023';
    end if;
    if v_score_b is not null and v_score_b < 0 then
      raise exception 'Scores cannot be negative.' using errcode = '22023';
    end if;

    if v_action = 'start' then
      if v_from <> 'scheduled' then
        raise exception 'Only scheduled matches can go live.' using errcode = 'P0001';
      end if;
      v_to := 'live';
      v_score_a := coalesce(v_score_a, 0);
      v_score_b := coalesce(v_score_b, 0);
      v_audit_action := 'match.started';
    elsif v_action = 'score' then
      if v_from <> 'live' then
        raise exception 'Scores can only be changed while a match is live.' using errcode = 'P0001';
      end if;
      if p_score_a is null or p_score_b is null then
        raise exception 'Enter both team scores.' using errcode = '22023';
      end if;
      v_to := 'live';
      v_audit_action := 'match.score_updated';
    elsif v_action = 'complete' then
      if v_from <> 'live' then
        raise exception 'Only live matches can be completed.' using errcode = 'P0001';
      end if;
      if v_score_a is null or v_score_b is null then
        raise exception 'Enter the final score before completing the match.' using errcode = '22023';
      end if;
      v_to := 'completed';
      v_audit_action := 'match.completed';
    elsif v_action = 'cancel' then
      if v_from not in ('scheduled', 'live') then
        raise exception 'This match cannot be cancelled.' using errcode = 'P0001';
      end if;
      v_to := 'cancelled';
      v_audit_action := 'match.cancelled';
    else
      raise exception 'Unknown match action.' using errcode = '22023';
    end if;

    update public.matches
       set status = v_to,
           score_a = v_score_a,
           score_b = v_score_b,
           started_at = case when v_action = 'start' then now() else started_at end,
           completed_at = case when v_to in ('completed', 'cancelled') then now() else completed_at end,
           updated_at = now()
     where id = p_match_id
    returning * into v_match;

    insert into public.audit_logs (action, actor_uid, actor_email, metadata)
    values (
      v_audit_action,
      auth.uid(),
      lower(v_actor.email),
      jsonb_build_object(
        'matchId', v_match.id,
        'title', v_match.title,
        'from', v_from,
        'to', v_to,
        'scoreA', v_match.score_a,
        'scoreB', v_match.score_b
      )
    );

    return jsonb_build_object(
      'id', v_match.id,
      'status', v_match.status,
      'scoreA', v_match.score_a,
      'scoreB', v_match.score_b,
      'startedAt', v_match.started_at,
      'completedAt', v_match.completed_at
    );
  end;
$$;

revoke all on function public.operate_match(uuid, text, integer, integer) from public;
grant execute on function public.operate_match(uuid, text, integer, integer) to authenticated;
