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
3. Click **Run** for each file. You should see `Success. No rows returned`.

   Alternatively, with the Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`.

This creates the identity, tournament, fixture and match tables plus teams, players, announcements and website content. It also installs indexes, RLS policies, permission helpers, privileged RPCs, audit triggers and the realtime publication. Migration `0004` creates the public `team-logos` Storage bucket with manager-only writes. Migration `0005` adds fixture metadata/config, duplicate and overlap guards, and the audited `publish_fixture_plan` / `reschedule_fixture` RPCs.

Migration `0006` adds the live match clock, event ledger and derived statistics. It installs the live RPCs (`operate_match_clock`, `record_match_event`, `edit_match_event`, `remove_match_event`, `recalculate_match`, and the version-checked `operate_match` that rejects manual score writes), revokes direct `matches` updates from clients, and publishes `match_events` and `match_statistics` to Realtime. It also sets `replica identity full` on both tables so scoped `DELETE` payloads contain the columns needed by RLS policies and client filters. All migrations are safe to re-run. Migration `0007` adds staff approval: `hossenahmedjony@gmail.com` is bootstrapped as an active Super Admin, every other account starts as `pending`, and a database trigger rejects any other `pending → active` transition. It also installs the audited `approve_user_access` RPC used by **Admin → Users → Approve**. This migration is safe to re-run, but re-running it after real approvals will set every non-approver account back to `pending`. Migration `0008` adds the audited `update_fixture` and `delete_fixture` RPCs so **Competition → Fixtures** supports full create/edit/delete; linked matches keep their history and only lose the fixture reference when a fixture is deleted. Migration `0009` completes admin control: audited `update_match` / `delete_match` RPCs for **Competition → Live matches**, audited `delete_site_content` for **Communication → Website content**, and protected `delete_user_account` for **Administration → Users & roles**. Account deletion removes the Supabase Auth identity and staff profile, but blocks deleting yourself, the designated approver or the last active Super Admin.

## 3. Enable sign-in providers (staff only)

In **Authentication → Providers**:

- **Email**: enable it. For a quick start, turn off **Confirm email** under **Authentication → Providers → Email** (or confirm your own account via the email link). This is for invited staff only; public viewers need no account.
- **Google** (optional): enable it, add your Google OAuth client ID/secret, then copy the **Callback URL** Supabase shows into your Google OAuth client's **Authorized redirect URIs**. Set `VITE_ENABLE_GOOGLE_SIGNIN=true` in `.env` and restart the dev server to show the Google button in the app. Until then the button stays hidden.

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

## 5. Hosting (optional)

Build with `npm run build` and deploy the `dist` folder to any static host. For a GitHub-connected Vercel deploy, follow [`DEPLOYMENT.md`](DEPLOYMENT.md). Add the final URL to Supabase's **Site URL** and **Redirect URLs**, and set `VITE_PUBLIC_APP_URL` to it before building so invitation links point to the right place.

## Troubleshooting

- **`Supabase is not configured`** — `.env` is missing or a value is empty; restart the dev server after editing it.
- **`Invalid login credentials`** — wrong password, or email confirmation is still required.
- **`This sign-in method is not enabled`** — enable the provider in Authentication → Providers.
- **`new row violates row-level security policy`** — the SQL migration was not applied, or your profile role/status was changed outside the supported flows.
- **Lists do not update live** — confirm the realtime publication blocks in `0003_full_management.sql`, `0005_fixture_engine.sql` and `0006_live_match_control.sql` ran. They must include `users`, `tournaments`, `fixtures`, `matches`, `match_events`, `match_statistics`, `invitations`, `audit_logs`, `teams`, `players`, `announcements`, `site_content` and `fixture_configs`.
- **Event deletes do not reach viewers** — confirm `0006_live_match_control.sql` ran. `match_events` and `match_statistics` need `replica identity full` so Realtime `DELETE` payloads keep the columns used by RLS and scoped filters.
- **Signed in but stuck on the approval page** — expected for every account except `hossenahmedjony@gmail.com`. Ask that account to approve you from **Admin → Users**.
- **Approve button is missing** — the browser only shows it to an active Super Admin signed in as `hossenahmedjony@gmail.com`; the RPC enforces the same rule server-side.
- **Invite says email mismatch** — accept the invite while signed in with the exact invited email.
- **Signup page says invite-only** — expected. Open a link from **Admin → Invitations** to create a staff account; viewers need no account.
- **Invitation link is invalid or expired** — ask a super admin or tournament admin to revoke the old invite and send a fresh link.
