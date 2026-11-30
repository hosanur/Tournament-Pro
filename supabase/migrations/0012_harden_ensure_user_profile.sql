-- Tournament Pro — make first-profile creation safe under concurrent auth callbacks.
-- Safe to re-run. Apply after 0011_registration_payments.sql.
--
-- Supabase fires onAuthStateChange at the same moment the player signup page
-- ensures the profile. Two simultaneous inserts for the same uid produced a
-- unique_violation (HTTP 409), leaving the client without a profile. The RPC now
-- treats that race as success by re-reading the row that won the insert.

create or replace function public.ensure_user_profile()
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_meta jsonb := coalesce(auth.jwt() -> 'user_metadata', '{}'::jsonb);
  v_name text := nullif(coalesce(
    v_meta ->> 'display_name', v_meta ->> 'name',
    auth.jwt() ->> 'display_name', auth.jwt() ->> 'name', ''
  ), '');
  v_photo text := nullif(coalesce(
    v_meta ->> 'avatar_url', v_meta ->> 'photo_url',
    auth.jwt() ->> 'avatar_url', auth.jwt() ->> 'picture', ''
  ), '');
  v_is_approver boolean := v_email = 'hossenahmedjony@gmail.com';
  v_has_staff_invite boolean := exists (
    select 1 from public.invitations
    where lower(coalesce(email, '')) = v_email and status = 'pending'
  );
  v_row public.users;
begin
  if v_uid is null then
    raise exception 'You must be signed in.' using errcode = '42501';
  end if;

  select * into v_row from public.users where uid = v_uid;

  if not found then
    begin
      insert into public.users (
        uid, email, display_name, photo_url, role, status, account_type,
        permission_overrides, tournament_ids, created_at, updated_at, last_login_at
      ) values (
        v_uid, v_email, coalesce(v_name, split_part(v_email, '@', 1), 'Player'), v_photo,
        case when v_is_approver then 'super_admin' else 'public_viewer' end,
        case when v_is_approver then 'active' when v_has_staff_invite then 'pending' else 'active' end,
        case when v_is_approver or v_has_staff_invite then 'staff' else 'player' end,
        '{}'::jsonb, '{}'::text[], now(), now(), now()
      ) returning * into v_row;
    exception
      when unique_violation then
        -- Another callback created the same profile first; use the winner's row.
        select * into v_row from public.users where uid = v_uid;
        if not found then
          raise;
        end if;
    end;
  else
    update public.users
       set last_login_at = now(),
           updated_at = now(),
           email = case when coalesce(email, '') = '' then v_email else email end,
           display_name = case when v_name is not null and display_name in ('', 'Member', 'Player') then v_name else display_name end,
           photo_url = case when v_photo is not null then v_photo else photo_url end,
           role = case when v_is_approver then 'super_admin' else role end,
           status = case when v_is_approver then 'active' else status end,
           account_type = case when v_is_approver then 'staff' else account_type end
     where uid = v_uid
    returning * into v_row;
  end if;

  return to_jsonb(v_row);
end;
$$;

revoke all on function public.ensure_user_profile() from public;
grant execute on function public.ensure_user_profile() to authenticated;
