-- Tournament Pro — fix admin registration statistics aggregation.
-- Safe to re-run. Apply after 0012_harden_ensure_user_profile.sql.
--
-- The previous function nested `count()`/`sum()` inside `jsonb_agg()`, which
-- Postgres rejects with SQLSTATE 42803 ("aggregate function calls cannot be
-- nested"). Aggregate per tournament in a CTE first, then aggregate the CTE rows
-- into the JSON array.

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

  with per_tournament as (
    select
      t.id,
      t.name,
      count(r.id)::integer as registrations,
      count(r.id) filter (where r.status = 'confirmed')::integer as confirmed,
      coalesce(sum(r.amount) filter (where r.payment_status = 'paid'), 0) as revenue
    from public.tournaments t
    left join public.registrations r on r.tournament_id = t.id
    group by t.id, t.name
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'tournamentId', id,
        'tournamentName', name,
        'registrations', registrations,
        'confirmed', confirmed,
        'revenue', revenue
      ) order by name
    ),
    '[]'::jsonb
  )
  into v_by_tournament
  from per_tournament;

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

revoke all on function public.get_registration_stats() from public;
grant execute on function public.get_registration_stats() to authenticated;
