# Tournament Pro

A complete, production-oriented tournament management system built on React + TypeScript, Vite and Supabase. Guests register without an account using manual payment verification, while Super Admins and scoped organisers manage tournaments, teams, players, captains, fixtures, live matches, payments, revenue, scores, announcements, admin accounts and website content from one console. Every write persists to Postgres and streams to the public website through Supabase Realtime.

> **No mock auth, no Firebase.** Identity, authorization, data and realtime all come from Supabase. The browser only receives the publishable anon key; `service_role` is never used client-side.

## What is included

| Area | Delivered |
| --- | --- |
| Public site | Anonymous browsing of published tournaments, fixtures, live matches, results, teams, player rosters, captains, announcements and editable website content |
| Guest registration | Account-free signup with a separate box for each player, first player saved as captain, payment method, Transaction ID and screenshot; status lookup with Registration ID + phone; resubmission after rejection |
| Areas & organizers | Multi-area model with per-organiser bKash/Nagad/Rocket/bank details, optional staff login link and scoped organizer desk |
| Payments & revenue | Separate payment-attempt ledger, one-step backend verification, color-coded status, CSV exports and area/tournament revenue reports |
| Admin console | One dashboard with control links and live counters for every management area |
| Tournaments | Create/edit/delete events, status, public/private visibility and players per team (drives the guest form) |
| Teams & players | Team CRUD with image upload to Supabase Storage or one of 10 built-in crests for teams without a logo, initials fallback, roster CRUD, jersey/position/status, player photo upload to Supabase Storage, Facebook profile-ID photo links, initials fallback for any broken image link, one captain per team through an atomic audited RPC |
| Fixtures & matches | Full fixture and match CRUD (create/edit/delete), tournament-linked teams, and a dedicated live control desk for the full clock lifecycle |
| Live match control | Start/pause/resume, half-time, second half, full-time and cancel; goals, own goals, penalties, cards and substitutions with player/team/time/operator audit records; atomic event edits/deletes with automatic score and statistics recalculation; idempotency keys, duplicate guards and optimistic version checks |
| Live alerts | Realtime top-right notifications for every goal, card and substitution, showing the team crest and name, player, minute and current score; auto-dismiss, operator self-skip and a public live-scoreboard link |
| Team logos everywhere | The same crest renders on the homepage match center, public live cards, tournament matches/fixtures/teams, admin match tables, the dashboard "Live now" panel and live event rows |
| Fixture engine | Configurable League, Group Stage, Group Stage + Knockout and Knockout formats, seeded draws, manual assignment, round-robin, brackets, auto-qualification, preview/validation and audited publish/edit/delete RPCs |
| Announcements | Site-wide or tournament-specific notices, drafts, publishing and pinning |
| Website content | Key/value content blocks with audited create, edit and delete; hero, about, banner and footer text are all DB-backed |
| Identity | Invite-only staff signup, Supabase Auth email/password, password reset, real sign-out, first-login pending profile, approval-gated admin access, protected account deletion; Google hidden until configured |
| Roles | Super Admin, Tournament Admin, Fixture Manager, Match Operator, Public Viewer with Active, Pending and Suspended account states |
| Permissions | Role matrix plus per-user grants/denies mirrored in client guards, Postgres RLS and RPCs; Super Admin is unconditional |
| Security | RLS on every table, `SECURITY DEFINER` RPCs for privileged writes, audit logs, last-super-admin protection, invite email lock, single-email approval guard |
| Realtime | Live subscriptions for users, invitations, tournaments, teams, players, fixtures, matches, match events/statistics, announcements, content and audit logs, plus a global new-event channel that powers live goal/card/substitution alerts |
| Testing | Permission-matrix, fixture-engine, match-operation, live-control, player-photo and registration unit tests with Vitest (34 tests), TypeScript typecheck and production build |

## Quick start

1. Install dependencies:

   ```bash
   npm install
   ```

2. Follow [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md) to create a Supabase project and apply all migrations.

3. Copy `.env.example` to `.env` and set your Supabase URL and **anon public** key:

   ```bash
   cp .env.example .env
   ```

4. Run the app:

   ```bash
   npm run dev
   ```

5. Verify the build and tests:

   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

6. Deploy from GitHub to Vercel using [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Role permissions

Super Admin always has every permission, even if a stale `false` override exists. Other roles follow the matrix below and can be refined with per-user overrides.

| Permission | Super Admin | Tournament Admin | Fixture Manager | Match Operator | Public Viewer |
| --- | :-: | :-: | :-: | :-: | :-: |
| Admin console | ✓ | ✓ | ✓ | ✓ | — |
| View tournaments | ✓ | ✓ | ✓ | ✓ | ✓ (public only) |
| Create / edit / delete tournaments | ✓ | ✓ | — | — | — |
| View / manage teams | ✓ | ✓ | view | view | view (public only) |
| View / manage players and captains | ✓ | ✓ | view | view | view (public only) |
| View / manage fixtures | ✓ | ✓ | ✓ | view | ✓ (public only) |
| View matches | ✓ | ✓ | ✓ | ✓ | ✓ (public only) |
| Operate matches | ✓ | ✓ | — | ✓ | — |
| View / publish announcements | ✓ | ✓ | view | view | ✓ (published only) |
| View / edit website content | ✓ | view | — | — | ✓ (public blocks) |
| View users | ✓ | ✓ | — | — | — |
| Manage users & roles | ✓ | — | — | — | — |
| View / manage invitations | ✓ | view | — | — | — |
| View audit log | ✓ | — | — | — | — |
| View / change settings | ✓ | ✓ | ✓ | — | — |

Visitors need no account. `public_viewer` is the fallback role for signed-in accounts that have not accepted a staff invitation. Public data is readable anonymously through RLS. The invite-only `organizer` role can open **Admin → Organizer desk** and only sees tournaments assigned to its linked organiser profile.

## Guest registration & manual payment workflow

The public flow is guest-first. A player never needs to sign up or sign in.

1. Open **Register**, choose a published tournament and complete the guest form: team name, phone, player boxes, squad notes, payment method, Transaction ID and screenshot. The number of player boxes comes from the tournament's **Players per team** setting (default 11); the first entered name becomes the captain and later boxes are optional. Setting it to **0** removes the fixed limit: the form starts with no player boxes and lets the guest add up to 30 optional players.
2. Payment numbers come from `get_registration_context(tournament_id)`, which reads only the organiser assigned to that tournament. No global payment setting is used.
3. The browser uploads the screenshot to the private `payment-screenshots` bucket and calls `create_guest_registration`. The row is created as **pending**; the client cannot confirm it.
4. The player is redirected to `/status?code=...&phone=...`. The status page accepts the same Registration ID + phone pair at any time and needs no password.
5. An authorised Super Admin or scoped organiser opens **Admin → Payment ledger** (or **Organizer desk**), compares the Transaction ID with the screenshot and approves or rejects the attempt.
6. `verify_and_confirm_payment` marks the payment approved and the registration confirmed atomically. `reject_payment` keeps the rejected attempt in the ledger and returns the registration to pending payment status.
7. The guest can resubmit from `/status` using the same Registration ID + phone. Every resubmission creates a new numbered attempt; rejected TrxIDs remain in the audit trail.

Revenue reports and CSV exports are derived only from approved payment attempts. Public registration must stay closed until real organiser payment numbers have been entered and verified. Gateway fields are schema-ready references only; no live gateway credentials or callbacks are implemented.

## Architecture map

```text
src/
├── config/supabase.ts        # SDK init (fails loudly if unconfigured)
├── types/                    # Domain models & permission types
├── lib/                      # Permission matrix, fixture engine, content helpers, formatting, errors
├── services/                 # Supabase Auth/Postgres/RPC wrappers + row mappers
├── store/                    # AuthProvider, ThemeProvider, ToastProvider
├── hooks/                    # Live Postgres subscription hooks
├── components/
│   ├── auth/                 # Route guards, auth shell
│   ├── layout/               # Public shell, admin shell, user menu
│   ├── domain/               # Role/status badges, public live match details
│   └── ui/                   # Glass primitives, modal, feedback, theme toggle
├── pages/
│   ├── public/               # Home, tournaments, detail, register, status lookup,
│   │                         # live, about, player dashboard
│   └── admin/                # Dashboard, tournaments, registrations, organizer desk,
│                             # areas, organizers, payment ledger, revenue, teams,
│                             # players, fixtures, fixture builder, matches, live control,
│                             # announcements, content, users, invites, audit, settings
└── styles/                   # Tokens, base, glass, layout, animation, toast, registrations
supabase/migrations/
├── 0001_initial.sql          # Identity, RBAC, tournaments, fixtures, matches, RLS, RPCs
├── 0002_live_matches.sql     # operate_match RPC and match timestamps
├── 0003_full_management.sql  # Teams, players/captains, announcements, content,
│                             # audit triggers, realtime and full-control permissions
├── 0004_team_logos.sql       # Public team-logo bucket with manager-only writes
├── 0005_fixture_engine.sql   # Fixture metadata/config, duplicate + overlap guards,
│                             # audited publish/reschedule RPCs, realtime config
├── 0006_live_match_control.sql # Match clock, event ledger, statistics, atomic RPCs,
│                             # version checks, duplicate guards and realtime publication
├── 0007_staff_approval.sql    # Pending staff accounts, designated approver RPC,
│                             # non-bypassable activation guard and pending counters
├── 0008_fixture_management.sql # Audited fixture edit/delete RPCs with schedule guards
├── 0009_admin_full_control.sql # Audited match/content/account delete RPCs and match edits
├── 0010_player_photos.sql    # Public player-photo bucket with manager-only writes
├── 0011_registration_payments.sql # Early payment columns and approval helper
├── 0012_harden_ensure_user_profile.sql # Profile bootstrap hardening
├── 0013_fix_registration_stats.sql # Registration statistics correction
├── 0014_multi_area_guest_registration.sql # Areas, organisers, guest registration,
│                                           # payment ledger, scoped RPCs and RLS
└── 0015_organizer_scope_hardening.sql # Separates global staff from scoped organisers
```

### Fixture builder workflow

Open **Competition → Fixture builder**, choose a tournament and format, then:

1. Set the first match time, match length, matches per day, venue and default group size.
2. Use **Draw** for a reproducible seeded draw, or assign teams manually. 32+ teams and variable group sizes are supported.
3. For **Group stage + Knockout**, finish group matches, use **Load top N per group** to calculate qualifiers from points/goal difference/goals scored, then generate the knockout preview. Future rounds appear as *Awaiting winner* and are only published once real teams exist.
4. Click **Generate preview** to see every calculated fixture. Validation reports duplicate pairings, invalid times and team-time overlaps before anything is written.
5. Click **Publish** to atomically create fixtures and ready-to-operate matches through the audited `publish_fixture_plan` RPC. Publishing again is rejected by the database's unique pair/plan constraints.
6. In **Competition → Fixtures**, **Reschedule** sends changes through `reschedule_fixture`; overlapping times are rejected by a trigger.

### Live match control workflow

Open **Competition → Live matches** and choose **Control** on a match. Only users with `matches.operate` can open the desk or mutate a match; direct table updates are revoked.

1. Start the match to begin the first half and the server-authoritative ticking clock. Use pause/resume, half-time, start second half and full-time as the game progresses. Full-time asks for confirmation and freezes further event entry.
2. Record goals, own goals, penalty goals, yellow/red cards and substitutions with team, player (plus the related player for substitutions), minute and an optional note. Every write stores the signed-in operator, a client idempotency key and an audit entry.
3. The RPC rejects event times ahead of the clock, exact duplicate signatures and stale expected versions. Scores and all team statistics are derived only from the event ledger; manual score writes are rejected.
4. Edit or delete any row in the event ledger. Both RPCs lock the match/event rows, verify expected versions, recalculate scores/statistics and write audit entries in the same transaction. A stale write shows **The match changed in another session. Refresh and try again.**
5. The public **Live matches** board and tournament detail pages update without a reload through scoped Realtime subscriptions. Viewers need no account.

### Staff approval workflow

1. `hossenahmedjony@gmail.com` is bootstrapped as an active Super Admin by `0007_staff_approval.sql`. If that account signs in before the migration is applied, `ensure_user_profile()` promotes it on first login.
2. Every other new sign-in or accepted invitation is created as `pending`. The user can sign in but sees only the waiting page; no permission is granted by the client or the server.
3. The designated approver opens **Admin → Users** and clicks **Approve** on a pending row. This calls the audited `approve_user_access` RPC, which rechecks the approver's active Super Admin role and email.
4. A database trigger rejects every other `pending → active` transition, including direct table writes and attempts by other Super Admins. The approver identity is never taken from the browser.

## Security model

1. **Public access is anonymous.** RLS exposes only public tournaments and their related public records. Staff accounts are invite-only; a signed-in user's profile starts as `pending` and stays that way until `hossenahmedjony@gmail.com` approves it.
2. **Client guards** (`RequireAuth`, `PermissionGate`) control navigation and UI only. They are deliberately not the security boundary.
3. **Row-level security** independently verifies roles and overrides for every read/write, including private tournaments and staff-only collections.
4. **RPCs** own every security-sensitive mutation: invitations, approvals, role changes, captain changes, content updates, audit writes and live match transitions. The invite acceptance RPC verifies the signed-in email matches the invite and locks the invite row; the approval RPC rechecks the designated approver on the server.
5. **Least privilege and auditability:** tournament admins cannot manage roles; only super admins can manage people. The last super admin cannot be demoted. Managed record changes and all privileged operations write audit logs.
6. **Publishable key only:** `.env` uses the Supabase URL and anon key. Never add a `service_role` key to the client.
7. **Live control is transactional:** clock transitions and event changes go through `operate_match_clock`, `record_match_event`, `edit_match_event`, `remove_match_event` and `recalculate_match`. They use `select ... for update` and expected-version checks (stale writes fail with SQLSTATE `40001`), idempotency keys plus exact-signature uniqueness, and audit logs. `match_events` and `match_statistics` use `replica identity full` so signed-out viewers also receive correct Realtime `DELETE` payloads under RLS.
8. **Payments are server-owned:** guests can only submit proof through `create_guest_registration` / `resubmit_guest_payment`. Approval and rejection use `verify_and_confirm_payment`, `reject_payment` and `reject_registration_scoped`, all with expected-version checks. Organizers can read only screenshots belonging to their assigned tournaments; gateway secrets never enter the browser.

## Extending the system

When adding a permission, update all mirrors together:

- `src/types/index.ts` (`Permission` union)
- `src/lib/permissions.ts` (label, group, role matrix)
- `public.has_permission()` in `supabase/migrations/0003_full_management.sql`
- `public.sanitize_overrides()` in the same migration
- `public.get_permission_catalog()` in the same migration

New user-facing tables should be added to the realtime publication block in the migration that creates them (`0003_full_management.sql`, `0005_fixture_engine.sql`, `0006_live_match_control.sql`, etc.) and given a matching subscription wrapper in `src/services/database-service.ts`. If viewers need filtered `DELETE` events, also set `replica identity full` on the table, as done for `match_events` and `match_statistics`.
