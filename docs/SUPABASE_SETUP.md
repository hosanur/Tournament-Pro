# Supabase setup (required)

Tournament Pro has no mock auth fallback. Follow these steps once per Supabase project.

## 1. Create a project

1. Go to <https://supabase.com/dashboard> and create a new project (the free tier is enough).
2. Wait until its status is **Active**.
3. Open **Project Settings → API** and copy:
   - **Project URL** → `VITE_SUPABASE_URL`
   - **anon public** key → `VITE_SUPABASE_ANON_KEY`

   Never put the `service_role` key in `.env` or any client-side code.

4. Put them in `.env` and restart the dev server:

   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   VITE_PUBLIC_APP_URL=http://localhost:5173
   ```

## 2. Apply the database schema

1. In the dashboard, open **SQL Editor → New query**.
2. Paste and run these files in order in the same SQL editor:
   1. [`0001_initial.sql`](../supabase/migrations/0001_initial.sql)
   2. [`0002_live_matches.sql`](../supabase/migrations/0002_live_matches.sql)
   3. [`0003_full_management.sql`](../supabase/migrations/0003_full_management.sql)
   4. [`0004_team_logos.sql`](../supabase/migrations/0004_team_logos.sql)
   5. [`0005_fixture_engine.sql`](../supabase/migrations/0005_fixture_engine.sql)
   6. [`0006_live_match_control.sql`](../supabase/migrations/0006_live_match_control.sql)
   7. [`0007_staff_approval.sql`](../supabase/migrations/0007_staff_approval.sql)
   8. [`0008_fixture_management.sql`](../supabase/migrations/0008_fixture_management.sql)
   9. [`0009_admin_full_control.sql`](../supabase/migrations/0009_admin_full_control.sql)
   10. [`0010_player_photos.sql`](../supabase/migrations/0010_player_photos.sql)
   11. [`0011_registration_payments.sql`](../supabase/migrations/0011_registration_payments.sql)
   12. [`0012_harden_ensure_user_profile.sql`](../supabase/migrations/0012_harden_ensure_user_profile.sql)
   13. [`0013_fix_registration_stats.sql`](../supabase/migrations/0013_fix_registration_stats.sql)
   14. [`0014_multi_area_guest_registration.sql`](../supabase/migrations/0014_multi_area_guest_registration.sql)
   15. [`0015_organizer_scope_hardening.sql`](../supabase/migrations/0015_organizer_scope_hardening.sql)
3. Click **Run** for each file. You should see `Success. No rows returned`.

   Alternatively, with the Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`.

This creates the identity, tournament, fixture and match tables plus teams, players, announcements and website content. It also installs indexes, RLS policies, permission helpers, privileged RPCs, audit triggers and the realtime publication. Migration `0004` creates the public `team-logos` Storage bucket with manager-only writes. Migration `0005` adds fixture metadata/config, duplicate and overlap guards, and the audited `publish_fixture_plan` / `reschedule_fixture` RPCs.

Migration `0006` adds the live match clock, event ledger and derived statistics. It installs the live RPCs (`operate_match_clock`, `record_match_event`, `edit_match_event`, `remove_match_event`, `recalculate_match`, and the version-checked `operate_match` that rejects manual score writes), revokes direct `matches` updates from clients, and publishes `match_events` and `match_statistics` to Realtime. It also sets `replica identity full` on both tables so scoped `DELETE` payloads contain the columns needed by RLS policies and client filters. All migrations are safe to re-run. Migration `0007` adds staff approval: `hossenahmedjony@gmail.com` is bootstrapped as an active Super Admin, every other account starts as `pending`, and a database trigger rejects any other `pending → active` transition. It also installs the audited `approve_user_access` RPC used by **Admin → Users → Approve**. This migration is safe to re-run, but re-running it after real approvals will set every non-approver account back to `pending`. Migration `0008` adds the audited `update_fixture` and `delete_fixture` RPCs so **Competition → Fixtures** supports full create/edit/delete; linked matches keep their history and only lose the fixture reference when a fixture is deleted. Migration `0009` completes admin control: audited `update_match` / `delete_match` RPCs for **Competition → Live matches**, audited `delete_site_content` for **Communication → Website content**, and protected `delete_user_account` for **Administration → Users & roles**. Account deletion removes the Supabase Auth identity and staff profile, but blocks deleting yourself, the designated approver or the last active Super Admin.

Migration `0010` adds the player-photo bucket. `0011`–`0013` add and correct the early registration-payment columns, harden profile bootstrap and fix registration statistics. Migration `0014` is the guest-first workflow: it creates `areas`, `organizers`, `registration_payments`, guest registration/status/resubmission RPCs, the private `payment-screenshots` bucket and per-tournament payment context. Migration `0015` hardens organizer scoping by separating global staff from scoped organizers in RLS for registrations, payments and screenshots. For an existing project that already has `0014` and `0015` applied, do not reapply them blindly; verify applied migrations first.

## 3. Enable sign-in providers (staff only)

In **Authentication → Providers**:

- **Email**: enable it. For a quick start, turn off **Confirm email** under **Authentication → Providers → Email** (or confirm your own account via the email link). This is for invited staff only; public viewers need no account.
- **Google**: keep disabled for the current requirement (`VITE_ENABLE_GOOGLE_SIGNIN=false`). The UI only shows the Google button when this value is explicitly `true`, and it must remain hidden until real OAuth credentials and redirects are configured.

Under **Authentication → URL Configuration**, set:

- **Site URL**: `http://localhost:5173` for development, your hosting URL in production.
- **Redirect URLs**: add `http://localhost:5173/**` and your hosting URL with `/**`.

Anonymous visitors can browse published tournaments, fixtures, results, live scores, teams, player rosters, captains, announcements and public website content immediately. Sign-in is only needed for staff access and invitation acceptance.

## 4. Bootstrap the approver and approve staff

Migration `0007` designates `hossenahmedjony@gmail.com` as the sole approver:

1. In the dashboard open **Authentication → Users → Add user** and create that account (or let it sign in through the invite flow).
2. Sign in once with that account. `ensure_user_profile()` creates its profile as `super_admin` / `active`; if the account already existed when the migration ran, the migration did the same promotion.
3. Every other account is created as `pending`. After sign-in it sees the waiting page and cannot open the console even if its role says `super_admin`.
4. The approver opens **Admin → Users** and clicks **Approve** on each pending row. The RPC writes an audit entry and the database guard blocks any other pending-to-active update.
5. The approver can now invite staff from **Admin → Invitations**. Accepted invitations assign the requested role but still remain `pending` until step 4.

   For the existing project, the seeded sign-in is `admin@tournamentpro.app` / `TournamentPro!2026`. That account is pending after `0007` and must be approved by the designated approver. Change its password before exposing the site publicly.

## 5. Configure areas, organisers and manual payments

Public registration is guest-first and must stay closed until real payment details are configured.

1. Open **Admin → Areas** and create the active areas you need (Dhaka, Chittagong, Sylhet, Rajshahi and Khulna are seeded by `0014`).
2. Open **Admin → Organizers** and create an organiser for each area. Enter real bKash/Nagad/Rocket numbers and/or bank details. These are the only values guests will see on the registration form.
3. Optionally link an existing active staff email to the organiser account. That account can then open **Admin → Organizer desk** and only sees tournaments assigned to it.
4. Open **Admin → Tournaments** and assign each tournament an area and organiser. Assignment also updates existing registrations and writes an audit log.
5. Verify that **Admin → Payment ledger** shows `payment-screenshots` proof correctly and that **Admin → Revenue** reports only approved attempts.
6. Only then set the tournament's `registration_open` flag to `true`. Until real payment numbers are verified, keep it `false`.

Gateway fields (`gateway_provider`, `gateway_mode`, `gateway_store_id`, `gateway_secret_ref`) are schema-ready references only. Do not put a live API secret in `gateway_secret_ref`; the browser never receives server secrets.

## 6. Hosting (optional)

Build with `npm run build` and deploy the `dist` folder to any static host. For a GitHub-connected Vercel deploy, follow [`DEPLOYMENT.md`](DEPLOYMENT.md). Add the final URL to Supabase's **Site URL** and **Redirect URLs**, and set `VITE_PUBLIC_APP_URL` to it before building so invitation links point to the right place.

## Troubleshooting

- **`Supabase is not configured`** — `.env` is missing or a value is empty; restart the dev server after editing it.
- **`Invalid login credentials`** — wrong password, or email confirmation is still required.
- **`This sign-in method is not enabled`** — enable the provider in Authentication → Providers.
- **`new row violates row-level security policy`** — the SQL migration was not applied, or your profile role/status was changed outside the supported flows.
- **Lists do not update live** — confirm the realtime publication blocks in `0003_full_management.sql`, `0005_fixture_engine.sql`, `0006_live_match_control.sql` and `0014_multi_area_guest_registration.sql` ran. They must include `users`, `tournaments`, `fixtures`, `matches`, `match_events`, `match_statistics`, `invitations`, `audit_logs`, `teams`, `players`, `announcements`, `site_content`, `fixture_configs`, `areas`, `organizers`, `registrations` and `registration_payments`.
- **Event deletes do not reach viewers** — confirm `0006_live_match_control.sql` ran. `match_events` and `match_statistics` need `replica identity full` so Realtime `DELETE` payloads keep the columns used by RLS and scoped filters.
- **Signed in but stuck on the approval page** — expected for every account except `hossenahmedjony@gmail.com`. Ask that account to approve you from **Admin → Users**.
- **Approve button is missing** — the browser only shows it to an active Super Admin signed in as `hossenahmedjony@gmail.com`; the RPC enforces the same rule server-side.
- **Invite says email mismatch** — accept the invite while signed in with the exact invited email.
- **Signup page says invite-only** — expected. Open a link from **Admin → Invitations** to create a staff account; viewers need no account.
- **Invitation link is invalid or expired** — ask a super admin or tournament admin to revoke the old invite and send a fresh link.
