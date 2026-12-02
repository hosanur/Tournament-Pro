# PROJECT_STATUS.md

Last audited: 2026-11-30

> Scope note: this audit was performed under the explicit instruction **“Do not modify or delete any existing project files. Only create or update PROJECT_STATUS.md.”** No code, database, git, archive, or environment changes were made in this step. A previously launched background page-building subagent was stopped immediately; it reported that it had created or modified **no files**.

---

## Completion pass — 2026-11-30

The audit below was a point-in-time snapshot. A follow-up completion pass has since implemented the remaining in-repo work:

- Fixed the four `OrganizerDeskPage.tsx` TypeScript errors. `ConfirmDialog` now accepts optional `description` and `children`; unused imports were removed.
- Added routes for `/status`, `/admin/organizer-desk`, `/admin/areas`, `/admin/organizers`, `/admin/payments` and `/admin/revenue` in `src/App.tsx`.
- Added public **Check status** navigation and made guest registration/status the primary public actions.
- Added admin navigation for Organizer desk, Payment ledger, Revenue, Areas and Organizers with permission checks.
- Created `AreasPage.tsx`, `OrganizersPage.tsx`, `PaymentsPage.tsx` and `RevenuePage.tsx` using the existing Supabase RPCs and RLS scoping.
- Added payment-attempt and revenue CSV exports plus styles for status lookup, organizer desk, stat grids and report tables.
- Updated `README.md`, `docs/SUPABASE_SETUP.md` and `docs/DEPLOYMENT.md` for the guest-first, multi-area manual-payment workflow and migrations through `0016`.

Verification after the completion pass:

- `npm.cmd run typecheck` — passed.
- `npm.cmd test` — 6 files / 34 tests passed.
- `npm.cmd run build` — passed.

Still external to code and therefore not completed here: entering real organiser payment numbers in Supabase, opening tournament registration, live Supabase E2E/RLS verification, git commit/push, Vercel deploy, database export and secure `.env` backup. The historical sections below remain useful as the original audit record.

---

## 1. Project overview and purpose

**Tournament Pro** is a React + TypeScript + Vite single-page application backed entirely by **Supabase** (Postgres, Auth, RLS, RPCs, Storage, Realtime). There is no mock auth, no fake success path, no Firebase, and no client-side `service_role` key.

The product is an esports tournament platform with two audiences:

- **Public / guests** — browse published tournaments and register without an account. Registration is guest-first: no signup, no login, no player account required.
- **Staff / organizers** — Super Admin and invite-only staff manage areas, tournaments, organizers, participants, payments, fixtures, live matches, content, and reports.

The current active product direction is a **multi-area, manual-payment-verification workflow**:

1. A player opens a tournament and sees payment details belonging **only to that tournament’s assigned organizer** (bKash, Nagad, Rocket, or bank details).
2. The player sends money manually, enters the Transaction ID, uploads a screenshot, and submits.
3. The entry is created as **Pending**; it is **not** confirmed by the browser.
4. An authorized Super Admin or scoped organizer checks the Transaction ID/screenshot in the backend and approves or rejects it.
5. Approval is a single backend RPC (`verify_and_confirm_payment`) that marks the payment approved **and** the registration confirmed atomically.
6. Rejected payments can be resubmitted by the guest using Registration ID + phone number; each resubmission creates a new payment attempt in a separate ledger.

The intended manual-verification wording from the requirement is: *“send money to the number shown for that tournament, then provide the Transaction ID and screenshot; the admin checks the Transaction ID and verifies, then approves.”*

---

## 2. Completed features

### 2.1 Previously committed and deployed baseline

Latest pushed commit: `8ad759a feat: complete Supabase tournament registration workflow` on branch `main`.

That committed baseline includes:

- Public browsing of published tournaments, fixtures, live matches, results, teams, player rosters, captains, announcements, and editable website content.
- Admin dashboard with live counters and management links.
- Tournament, team, player/captain, fixture, match, announcement, and website-content CRUD.
- Fixture builder and live match control.
- Supabase Auth with invite-only staff approval workflow.
- Role-based permissions and Postgres RLS.
- Audit logging.
- Storage buckets for team logos, player photos, and payment screenshots.
- Realtime subscriptions through Supabase.
- SPA Vercel configuration (`vercel.json`).
- Deployment: `dpl_FkbZLrwPS9SWGyCbKeEJvPRpNyTW`, production URL `https://tournament-pro-ten.vercel.app`.

### 2.2 Guest-first registration workflow — implemented in working tree

- `src/pages/public/RegisterPage.tsx` rewritten as a **guest registration** page.
- Required guest fields:
  - Phone Number
  - Team Name
  - Captain name in the first player box
  - One optional player box for every additional slot in the tournament's `team_size`
  - When `team_size` is `0`, no fixed squad limit is applied: the form starts with no player boxes and allows up to 30 optional players; the first entered name is still the captain
  - Squad notes
  - Payment method
  - Transaction ID
  - Payment screenshot
- The first entered player is stored as captain (`isCaptain: true`); Game ID is no longer collected.
- No login/signup is required to submit a registration.
- `src/lib/guest-registration.ts` adds client-side validation methods:
  - `validateGuestRegistration`
  - `validateStatusLookup`
  - `availablePaymentMethods`
  - `phoneDigits`
  - `GUEST_PAYMENT_METHODS`
- Registration ID format generated in the backend: `TRP-YYYYMMDD-XXXXXXXX`.
- After submit, the UI navigates to `/status?code=...&phone=...`.

### 2.3 Dynamic per-tournament payment display — implemented

- Payment details are fetched by `get_registration_context(p_tournament_id)` from the **selected tournament’s assigned organizer**, never from a global site setting.
- Public context includes:
  - tournament name, location, format
  - area name
  - organizer name and phone
  - payment numbers/methods
  - entry fee and slot information
  - gateway readiness metadata
  - manual verification instructions
- Supported manual methods: `bKash`, `Nagad`, `Rocket`, `Bank Transfer`.
- Payment methods shown are filtered to those actually configured for that organizer.
- Obsolete global `site_content` payment keys were removed from the public payment path.

### 2.4 Status lookup and resubmission — implemented but not routed

- `src/pages/public/StatusLookupPage.tsx` created.
- Lookup requires **Registration ID + phone number** via `lookup_registration`.
- Shows registration status, payment status, organizer/tournament details, and proof.
- Rejected payments can be resubmitted via `resubmitGuestPayment` with a new Transaction ID and screenshot.
- Deep link support exists for `?code=...&phone=...`.
- **Important:** this page exists but is not yet wired into `src/App.tsx` or public navigation, so `/status` currently falls through to the not-found route.

### 2.5 Separate payment ledger — implemented

Migration `0014_multi_area_guest_registration.sql` adds `public.registration_payments`:

- One row per payment submission attempt.
- Linked to registration, tournament, and organizer.
- Stores method, destination number, Transaction ID, screenshot path, amount, status, review note, reviewer, and timestamps.
- Statuses: `pending`, `approved`, `rejected`.
- Duplicate protection: unique index on `(payment_method, upper(btrim(transaction_id)))`.
- Legacy registration-level TrxID index was dropped so the new ledger works.
- Existing legacy payment rows were backfilled once into the ledger.

### 2.6 Backend-verified approval — implemented

- `verify_and_confirm_payment` approves payment and confirms registration in one `SECURITY DEFINER` RPC.
- `reject_payment` rejects the pending proof and marks registration payment status as `failed`.
- `reject_registration_scoped` rejects an entire registration.
- Optimistic locking via `p_expected_version` prevents stale duplicate reviews.
- Legacy unscoped/two-step RPCs were revoked from clients:
  - `create_registration`
  - `resubmit_registration_payment`
  - `verify_registration_payment`
  - `fail_registration_payment`
  - `approve_registration`
  - `reject_registration`
- No frontend path can mark a registration confirmed.

### 2.7 Multi-area and organizer model — implemented

- Areas seeded: Dhaka, Chittagong, Sylhet, Rajshahi, Khulna.
- `public.organizers` stores per-organizer:
  - area
  - name, phone, email
  - bKash / Nagad / Rocket numbers
  - bank details
  - gateway provider, mode, store ID, and secret reference
  - `payment_editable`
  - `is_active`
- `users.organizer_id` links an invited staff account to one organizer profile.
- `tournaments.area_id` and `tournaments.organizer_id` assign tournaments.
- `assign_tournament_organizer` updates tournament and its registrations, and writes an audit log.
- `src/pages/admin/TournamentsAdminPage.tsx` includes area/organizer assignment controls.
- `src/pages/admin/RegistrationsAdminPage.tsx` uses one-step scoped verification and scoped rejection.

### 2.8 Organizer desk — partially implemented

- `src/pages/admin/OrganizerDeskPage.tsx` created with:
  - scoped tournament filtering
  - scoped registration list
  - search by Registration ID, player, captain, team, phone, squad names, TrxID
  - approve / reject payment actions
  - reject registration action
  - screenshot proof opening via signed URL
  - scoped CSV export
  - scoped revenue stat cards
  - payment-detail editing when `payment_editable` allows it
- **Not yet routed** in `src/App.tsx` or added to `AdminLayout` navigation.
- Currently has four TypeScript errors listed in section 8.

### 2.9 RLS and scoping hardening — implemented and applied

- Migration `0014_multi_area_guest_registration.sql` applied successfully (`MIGRATION_OK`).
- Migration `0015_organizer_scope_hardening.sql` applied successfully (`MIGRATION_OK`).
- 0015 fixes a 0014 gap where an organizer with view permissions could read all registrations/payments.
- New helpers:
  - `is_global_staff()`
  - `is_scoped_organizer()`
- Global staff and scoped organizers are now separated in RLS policies for:
  - areas
  - organizers
  - tournaments
  - registrations
  - registration_payments
  - payment screenshot storage objects
- Guest screenshot path format: `guests/<32hex>/<tournament_uuid>/<image_uuid>.<ext>`.
- Organizers may read/delete screenshots only for tournaments assigned to them.

### 2.10 Gateway-ready configuration — schema only

- Organizer records support:
  - `gateway_provider`
  - `gateway_mode`
  - `gateway_store_id`
  - `gateway_secret_ref`
- `gateway_secret_ref` is only a server-side secret name/reference, never an API secret in the browser.
- Manual bKash/Nagad/Rocket verification remains the active path.
- No live gateway credentials or payment gateway callbacks are implemented.

### 2.11 Verification already performed

- `npm.cmd test` → **5 test files passed, 30 tests passed**.
- `npm.cmd run typecheck` currently fails with the four errors in section 8.
- `npx.cmd tsc -p tsconfig.app.json --noEmit --incremental false --pretty false` reproduces those four errors.
- Because typecheck fails, `npm.cmd run build` is expected to fail until they are fixed.

---

## 3. Incomplete features

### 3.1 Blocking code issues

1. `src/pages/admin/OrganizerDeskPage.tsx` has four TypeScript errors:
   - `TS6133: 'FormEvent' is declared but its value is never read.`
   - `TS6133: 'Eye' is declared but its value is never read.`
   - `TS2322` at line 341: `ConfirmDialog` is passed unsupported `children` and `description` props.
   - `TS2322` at line 367: same `ConfirmDialog` prop mismatch.
2. `ConfirmDialog` currently supports: `open`, `title`, `message`, `confirmLabel`, `danger`, `busy`, `onCancel`, `onConfirm`. It does **not** support `children` or `description`.
3. `npm.cmd run build` cannot pass until these errors are fixed.

### 3.2 Missing routes and navigation

- `src/App.tsx` does **not** include:
  - `/status`
  - `/admin/organizer-desk`
  - planned `/admin/areas`
  - planned `/admin/organizers`
  - planned `/admin/payments`
  - planned `/admin/revenue`
- `RegisterPage.tsx` already navigates to `/status?code=...&phone=...`, so the missing `/status` route is a user-visible break.
- `src/components/layout/PublicLayout.tsx` still has no “Check status” link and still uses older guest-inconsistent wording such as “Player sign up” / “Sign in”.
- `src/components/layout/AdminLayout.tsx` still has no nav entries for the organizer desk or the planned areas/organizers/payments/revenue pages.
- `src/styles/registrations.css` still needs styling for the new status lookup and organizer desk sections.

### 3.3 Admin UI still to create

Backend RPC wrappers exist, but standalone admin pages are not created for:

- Areas CRUD
- Organizers CRUD and payment configuration
- Payment transaction review ledger
- Area-wise / tournament-wise revenue report

The backend functions already exist for these; the UI is missing.

### 3.4 End-to-end verification still outstanding

Not yet E2E verified in a real browser:

- guest submit → `/status` lookup
- rejected payment → resubmit → pending → approve
- duplicate TrxID prevention from two different registrations
- organizer A cannot see organizer B’s registrations/payments/screenshots
- Super Admin area-wise and tournament-wise revenue report correctness
- CSV export contents and scoping
- signed screenshot URL access after RLS hardening
- registration closed / slots full behavior

### 3.5 Payment configuration not production-ready

- The existing real tournament `1bc2e90c-5eb7-47a1-8af5-0db6c04bc82d` (“Tajkathi Minibar Football Tournament”) has `registration_open=false`.
- Organizer payment numbers are not configured in production.
- Public registration must stay closed until real per-organizer payment details are entered and verified.

### 3.6 Gateway integration not implemented

- Gateway schema/config fields exist only.
- No SSLCommerz / bKash / Nagad / Rocket merchant credentials, callbacks, IPN verification, refunds, or reconciliation are implemented.
- `VITE_ENABLE_GOOGLE_SIGNIN` must remain `false`.

### 3.7 Documentation drift

- `README.md` describes the older account-based platform and does not document guest registration, areas, organizers, per-tournament payments, or the payment ledger.
- `docs/SUPABASE_SETUP.md` lists migrations only through `0009`/`0010` in its visible instructions.
- `docs/DEPLOYMENT.md` is useful for Vercel but does not cover the new payment workflow.
- No `supabase/config.toml` exists; migrations were applied manually through SQL tooling.

### 3.8 Git, deployment, and backup state

- Current branch: `main`.
- Latest pushed commit: `8ad759a`.
- Current guest-first work is **uncommitted and unpushed**.
- Vercel deployment still points at the older deployed baseline.
- Vercel Deployment Protection is enabled; the previous automation bypass was revoked.
- ZIP, GitHub push, database export, and `.env` backup were requested earlier but **were not performed** because the latest instruction allowed only `PROJECT_STATUS.md` changes.

### 3.9 Requested backup/archival status

| Requested item | Status | Reason |
| --- | --- | --- |
| Full project folder ZIP | Not created | Latest instruction permitted only `PROJECT_STATUS.md` changes |
| GitHub push | Not performed | Latest instruction permitted only `PROJECT_STATUS.md` changes; current guest-first work remains local/uncommitted |
| Database export | Not performed | Latest instruction permitted only `PROJECT_STATUS.md` changes |
| `.env` backup | Not created | Latest instruction permitted only `PROJECT_STATUS.md` changes; secrets must not be copied or committed |
| `PROJECT_STATUS.md` | Created by this audit | Allowed |

---

## 4. Current project structure

### 4.1 Top-level folder

```text
C:\Users\Hossen\Documents\Default Project\
├── .git\
├── .vercel\                 (local Vercel metadata; gitignored)
├── dist\                    (build output; gitignored)
├── docs\
│   ├── DEPLOYMENT.md
│   └── SUPABASE_SETUP.md
├── node_modules\            (gitignored)
├── portfolio\               (separate, untracked; must not be committed/merged/deleted/modified)
├── public\
├── src\
├── supabase\
│   └── migrations\
├── .env                     (gitignored; secret values redacted here)
├── .env.example
├── .env.local               (gitignored; contains VERCEL_OIDC_TOKEN locally)
├── .gitignore
├── index.html
├── package-lock.json
├── package.json
├── PROJECT_STATUS.md        (this file)
├── README.md
├── tsconfig.app.json
├── tsconfig.json
├── tsconfig.node.json
├── vercel.json
└── vite.config.ts
```

`src` contains 91 files / about 632 KB at the time of this audit.

### 4.2 Source layout

```text
src\
├── App.tsx                         Routes; still missing /status and new admin routes
├── main.tsx
├── vite-env.d.ts
├── components\
│   ├── auth\
│   ├── domain\
│   ├── layout\
│   └── ui\
├── config\
│   └── supabase.ts                 Publishable Supabase client only
├── hooks\
│   ├── useDomainData.ts            Includes useAreas, useOrganizers, payment hooks
│   ├── useLiveCollection.ts
│   └── useMatchClock.ts
├── lib\
│   ├── guest-registration.ts       New guest validation helpers
│   ├── permissions.ts              New organizer role/permissions
│   ├── exports.ts
│   ├── content.ts
│   ├── errors.ts
│   ├── format.ts
│   ├── fixture-engine.ts
│   ├── match-control.ts
│   ├── matches.ts
│   ├── player-photo.ts
│   ├── team-logos.ts
│   └── *.test.ts
├── pages\
│   ├── admin\
│   │   ├── OrganizerDeskPage.tsx   New; unrouted; type errors pending
│   │   ├── RegistrationsAdminPage.tsx
│   │   ├── TournamentsAdminPage.tsx
│   │   └── ... existing admin pages
│   ├── auth\
│   ├── errors\
│   ├── public\
│   │   ├── RegisterPage.tsx        Guest-first registration
│   │   ├── StatusLookupPage.tsx    New; unrouted
│   │   ├── PlayerDashboardPage.tsx
│   │   └── ... existing public pages
│   ├── ProfilePage.tsx
│   └── MyAccessPage.tsx
├── services\
│   ├── auth-service.ts
│   ├── database-service.ts         Guest/RPC/area/organizer/payment wrappers
│   ├── functions-api.ts
│   └── mappers.ts
├── store\
│   ├── AuthProvider.tsx
│   ├── ThemeProvider.tsx
│   └── ToastProvider.tsx
├── styles\
│   ├── registrations.css
│   ├── layout.css
│   ├── glass.css
│   ├── base.css
│   ├── tokens.css
│   ├── animations.css
│   └── *.module.css
└── types\
    └── index.ts                    Area, Organizer, PaymentRecord, RegistrationContext, etc.
```

### 4.3 Supabase migrations

```text
supabase/migrations/
├── 0001_initial.sql
├── 0002_live_matches.sql
├── 0003_full_management.sql
├── 0004_team_logos.sql
├── 0005_fixture_engine.sql
├── 0006_live_match_control.sql
├── 0007_staff_approval.sql
├── 0008_fixture_management.sql
├── 0009_admin_full_control.sql
├── 0010_player_photos.sql
├── 0011_registration_payments.sql
├── 0012_harden_ensure_user_profile.sql
├── 0013_fix_registration_stats.sql
├── 0014_multi_area_guest_registration.sql   Applied; untracked in git
└── 0015_organizer_scope_hardening.sql        Applied; untracked in git
```

### 4.4 Current git worktree state

Modified tracked files:

```text
src/components/domain/RoleBadge.tsx
src/hooks/useDomainData.ts
src/lib/permissions.ts
src/pages/admin/RegistrationsAdminPage.tsx
src/pages/admin/TournamentsAdminPage.tsx
src/pages/public/PlayerDashboardPage.tsx
src/pages/public/RegisterPage.tsx
src/services/database-service.ts
src/services/mappers.ts
src/types/index.ts
```

Untracked files/folders:

```text
portfolio/                                      (exclude from all project commits)
src/lib/guest-registration.ts
src/pages/admin/OrganizerDeskPage.tsx
src/pages/public/StatusLookupPage.tsx
supabase/migrations/0014_multi_area_guest_registration.sql
supabase/migrations/0015_organizer_scope_hardening.sql
PROJECT_STATUS.md                               (this report)
```

---

## 5. Technologies and dependencies used

### 5.1 Runtime

- **Node.js**: use a current Node 20 LTS / 22 LTS release compatible with Vite 8 (Node 20.19+ recommended).
- **npm**: standard Node package manager.
- **TypeScript**: strict mode, `noUnusedLocals` and `noUnusedParameters` enabled.

### 5.2 Frontend dependencies from `package.json`

| Package | Version | Purpose |
| --- | --- | --- |
| `react` | `^19.3.1` | UI runtime |
| `react-dom` | `^19.3.1` | DOM renderer |
| `react-router-dom` | `^7.18.7` | Routing |
| `@supabase/supabase-js` | `^2.119.2` | Supabase Auth, Postgres client, Storage, Realtime |
| `lucide-react` | `^1.82.0` | Icon set |

### 5.3 Dev dependencies

| Package | Version | Purpose |
| --- | --- | --- |
| `vite` | `^8.4.0` | Dev server and production bundler |
| `@vitejs/plugin-react` | `^6.3.0` | React plugin for Vite |
| `typescript` | `~5.9.3` | Type checking |
| `vitest` | `^5.1.2` | Unit tests |
| `@types/node` | `^24.10.1` | Node typings |
| `@types/react` | `^19.3.3` | React typings |
| `@types/react-dom` | `^19.3.0` | ReactDOM typings |

### 5.4 Scripts

```json
{
  "dev": "vite",
  "build": "tsc -b && vite build",
  "preview": "vite preview",
  "typecheck": "tsc -b --pretty false",
  "test": "vitest run",
  "test:watch": "vitest"
}
```

On Windows PowerShell, `npm.ps1` may be blocked; use `npm.cmd` explicitly.

### 5.5 Build/deploy

- Vite SPA output: `dist`.
- `vercel.json` sets framework `vite`, build command `npm run build`, output `dist`, and an SPA rewrite to `/index.html`.
- Git remote: `https://github.com/hosanur/Tournament-Pro.git`.

---

## 6. Database configuration and schema

### 6.1 Supabase project

- Supabase project ref: `jnepdfgdgtpibvyoyzze`.
- Supabase URL: `https://jnepdfgdgtpibvyoyzze.supabase.co`.
- Client uses only the **publishable anon key** configured in `.env`.
- The local `.env` contains the configured publishable anon key; its value is intentionally **not reproduced in this report**.
- `service_role` is never used in client code and must never be added to `.env`.
- No `supabase/config.toml` exists in this repo.
- Migrations `0001` through `0015` are applied in the live Supabase project; `0014` and `0015` returned `MIGRATION_OK`.

### 6.2 Core tables

Existing platform tables include:

- `public.users`
- `public.tournaments`
- `public.teams`
- `public.players`
- `public.announcements`
- `public.site_content`
- `public.audit_logs`
- `public.fixture_configs`
- `public.match_events`
- `public.match_statistics`
- `public.registrations`

New guest/multi-area tables from migration `0014`:

#### `public.areas`

- `id uuid primary key`
- `name text not null`
- `slug text not null unique`
- `description text`
- `city text`
- `is_active boolean`
- `created_at`, `updated_at`

Seeded areas: Dhaka, Chittagong, Sylhet, Rajshahi, Khulna.

#### `public.organizers`

- `id uuid primary key`
- `area_id uuid -> areas.id`
- `name`, `phone`, `email`
- `bkash_number`, `nagad_number`, `rocket_number`, `bank_details`
- `gateway_provider` (`none`, `sslcommerz`, `bkash`, `nagad`, `rocket`, `other`)
- `gateway_mode` (`disabled`, `sandbox`, `live`)
- `gateway_store_id`
- `gateway_secret_ref` — secret name/reference only, not an API secret
- `payment_editable boolean default false`
- `is_active boolean default true`
- `created_by`, `created_at`, `updated_at`

#### `public.registration_payments`

- `id uuid primary key`
- `registration_id -> registrations.id on delete cascade`
- `tournament_id -> tournaments.id on delete cascade`
- `organizer_id -> organizers.id on delete set null`
- `attempt integer`
- `payment_method`
- `payment_number`
- `transaction_id`
- `screenshot_path`
- `amount numeric(12,2)`
- `status` (`pending`, `approved`, `rejected`)
- `review_note`
- `submitted_by`, `reviewed_by`, `reviewed_at`
- `created_at`, `updated_at`

### 6.3 Altered tables

#### `public.users`

Added:

- `organizer_id uuid -> organizers.id`
- unique partial index so one user links to at most one organizer.

Roles now include:

- `super_admin`
- `tournament_admin`
- `fixture_manager`
- `match_operator`
- `organizer`
- `public_viewer`

#### `public.tournaments`

Added:

- `area_id uuid -> areas.id`
- `organizer_id uuid -> organizers.id`

Existing real tournament:

- ID: `1bc2e90c-5eb7-47a1-8af5-0db6c04bc82d`
- Name: “Tajkathi Minibar Football Tournament”
- Entry fee: `100`
- Max participants: `10`
- `registration_open=false`
- Assigned to Dhaka by migration `0014`.

#### `public.registrations`

Added:

- `is_boolean` style guest flag: `is_guest boolean default true`
- `player_details text`
- `area_id`
- `organizer_id`
- `phone_digits`
- `user_id` is now nullable so guests can register.
- `email` defaults to empty string.
- Unique partial indexes prevent active duplicate guest phone numbers per tournament; the legacy Game ID indexes were removed because Game ID is no longer collected.

### 6.4 Storage buckets

Buckets managed by migrations:

- `team-logos` — public or controlled by migration policies.
- `player-photos` — controlled by migration policies.
- `payment-screenshots` — private.

Guest screenshot path format:

```text
guests/<32hex-token>/<tournament-uuid>/<image-uuid>.<ext>
```

Storage RLS allows:

- anonymous insert only for correctly formatted guest paths
- authenticated owner read/delete for own paths
- Super Admin / global staff read/delete by permission
- scoped organizer read/delete only for assigned tournaments

### 6.5 Important RPCs

Guest/public-callable:

- `get_registration_context(uuid)`
- `create_guest_registration(...)`
- `lookup_registration(text, text)`
- `resubmit_guest_payment(...)`

Authenticated/staff RPCs:

- `verify_and_confirm_payment(uuid, integer, text)`
- `reject_payment(uuid, integer, text)`
- `reject_registration_scoped(uuid, integer, text)`
- `create_area`, `update_area`, `delete_area`
- `create_organizer`, `update_organizer`, `delete_organizer`
- `assign_tournament_organizer`
- `update_organizer_payment_info`
- `get_registration_stats`
- `get_revenue_report(uuid, uuid)`

Permission/scope helpers:

- `has_permission(text)`
- `is_super_admin()`
- `is_global_staff()`
- `is_scoped_organizer()`
- `current_organizer_id()`
- `tournament_is_assigned(uuid)`
- `require_super_admin()`
- `require_scoped_registration_manager(uuid)`

### 6.6 Payment lifecycle

```text
guest submits
  -> registration status = pending
  -> payment ledger row status = pending

authorized reviewer approves
  -> payment ledger row status = approved
  -> registration payment status = paid
  -> registration status = confirmed

authorized reviewer rejects proof
  -> payment ledger row status = rejected
  -> registration payment status = failed
  -> registration status = pending
  -> guest may resubmit; new ledger attempt is created

authorized reviewer rejects registration
  -> registration status = rejected
```

Revenue is derived from approved payment ledger rows and scoped by `tournament_is_assigned`.

### 6.7 Access control

- Super Admin: `hossenahmedjony@gmail.com`, sole approver/Super Admin.
- Other staff are invite-only and remain pending until approved.
- Google sign-in stays disabled: `VITE_ENABLE_GOOGLE_SIGNIN=false`.
- Organizers can only see assigned tournaments unless they are global staff or Super Admin.
- Organizers may edit their own payment details only when `organizers.payment_editable=true`; gateway fields remain Super Admin-only.

---

## 7. Environment variables required

`.env.example` contains:

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_PUBLIC_APP_URL=
VITE_ENABLE_GOOGLE_SIGNIN=false
```

| Variable | Required | Purpose | Notes |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Yes | Supabase project URL | Publishable; safe for browser |
| `VITE_SUPABASE_ANON_KEY` | Yes | Supabase publishable anon key | Safe for browser under RLS; never use `service_role` |
| `VITE_PUBLIC_APP_URL` | Optional | Public base URL used when copying invitation links | Defaults to `window.location.origin` |
| `VITE_ENABLE_GOOGLE_SIGNIN` | Optional | Enables Google sign-in UI after Supabase OAuth setup | Must remain `false` per current requirement |

Local-only file:

- `.env.local` contains `VERCEL_OIDC_TOKEN`.
- `.env`, `.env.local`, and `.env.*.local` are gitignored.
- Do not commit, share, or back up secrets into the repository. If a `.env` backup is requested, keep it outside git and store it securely.

Current local `.env` keys present:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
VITE_PUBLIC_APP_URL
VITE_ENABLE_GOOGLE_SIGNIN
```

Secret values are intentionally omitted from this report.

---

## 8. Known bugs and issues

### 8.1 Build-blocking

1. `src/pages/admin/OrganizerDeskPage.tsx(1,34)` — `FormEvent` imported but unused.
2. `src/pages/admin/OrganizerDeskPage.tsx(8,3)` — `Eye` imported but unused.
3. `src/pages/admin/OrganizerDeskPage.tsx(341,8)` — `ConfirmDialog` passed unsupported `children` and `description`.
4. `src/pages/admin/OrganizerDeskPage.tsx(367,8)` — same `ConfirmDialog` mismatch.

Fix direction: remove unused imports, and pass the description/details through `message` or render the details outside `ConfirmDialog`.

### 8.2 User-visible flow gaps

- Guest registration navigates to `/status`, but `/status` is not routed.
- `StatusLookupPage.tsx` is unreachable from navigation.
- `OrganizerDeskPage.tsx` is unreachable from routes/navigation.
- Public navigation still emphasizes player signup/login instead of guest registration/status lookup.
- Admin navigation lacks areas, organizers, payments, revenue, and organizer desk.

### 8.3 Data/config gaps

- Organizer payment numbers are not configured for production.
- Existing tournament is closed (`registration_open=false`).
- Gateway is schema-ready only; no live merchant credentials or callbacks.
- Google sign-in must remain disabled.
- `supabase/config.toml` missing; migrations were applied manually.

### 8.4 Process/state gaps

- Guest-first work is uncommitted; GitHub still has only commit `8ad759a`.
- Production deployment still reflects older committed baseline.
- Vercel Deployment Protection is enabled and the previous automation bypass was revoked.
- Docs are outdated relative to the guest-first feature set.
- E2E verification not yet run.
- `portfolio/` is untracked and must remain excluded from all project operations.
- ZIP / push / database export / `.env` backup were requested but not performed due the latest file-change restriction.

### 8.5 Test status

- Unit tests pass: **30/30**.
- Typecheck fails with the four errors above.
- Build is expected to fail until typecheck passes.

---

## 9. Exact instructions to run the project on a new PC

### 9.1 Important reality check

If you `git clone` the repository today, you will get commit `8ad759a`, which is the older baseline. The guest-first files listed in section 4.4 are still local and uncommitted.

To run the **current working version**, one of these must happen first:

- authorize committing/pushing the current work, then clone; or
- copy the current working folder to the new PC, excluding `portfolio/`, `node_modules/`, `dist/`, `.vercel/`, `.env`, and `.env.local`.

Do **not** copy, merge, commit, or modify `portfolio/`.

### 9.2 Fresh clone of committed baseline

```powershell
git clone https://github.com/hosanur/Tournament-Pro.git
cd Tournament-Pro
npm.cmd ci
Copy-Item .env.example .env
```

Edit `.env` and fill:

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<publishable-anon-key>
VITE_PUBLIC_APP_URL=http://localhost:5173
VITE_ENABLE_GOOGLE_SIGNIN=false
```

Never add a `service_role` key.

### 9.3 Supabase setup on a new project

1. Create a Supabase project.
2. Copy Project URL and publishable anon key into `.env`.
3. Enable Email auth in Supabase Auth.
4. Keep Google sign-in disabled.
5. Set Site URL / redirect URL to `http://localhost:5173` for local development and `https://<your-domain>` for production.
6. In Supabase SQL Editor, apply migrations in numeric order:
   - `0001_initial.sql`
   - `0002_live_matches.sql`
   - `0003_full_management.sql`
   - `0004_team_logos.sql`
   - `0005_fixture_engine.sql`
   - `0006_live_match_control.sql`
   - `0007_staff_approval.sql`
   - `0008_fixture_management.sql`
   - `0009_admin_full_control.sql`
   - `0010_player_photos.sql`
   - `0011_registration_payments.sql`
   - `0012_harden_ensure_user_profile.sql`
   - `0013_fix_registration_stats.sql`
   - `0014_multi_area_guest_registration.sql`
   - `0015_organizer_scope_hardening.sql`
7. Confirm buckets exist: `team-logos`, `player-photos`, `payment-screenshots`.
8. Bootstrap/approve the Super Admin account for `hossenahmedjony@gmail.com`.
9. Create at least one active organizer with real bKash/Nagad/Rocket/bank details.
10. Assign that organizer to an active area and tournament.
11. Set tournament `registration_open=true` only after payment details are verified.

For an existing project that already has migrations through `0015`, do not reapply blindly; verify applied migrations first.

### 9.4 Install and run — Windows PowerShell

```powershell
cd "C:\Users\Hossen\Documents\Default Project"
npm.cmd ci
npm.cmd dev
```

Open:

```text
http://localhost:5173
```

### 9.5 Verify

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

Current status:

- `npm.cmd test` passes.
- `npm.cmd run typecheck` fails until the four `OrganizerDeskPage.tsx` errors are fixed.
- `npm.cmd run build` will fail until typecheck passes.

### 9.6 macOS / Linux equivalent

```bash
npm ci
npm run dev
npm run typecheck
npm test
npm run build
```

---

## 10. Next steps required to continue development

Recommended order:

1. **Get explicit permission to lift the “only PROJECT_STATUS.md” restriction.**
2. Fix the four `OrganizerDeskPage.tsx` TypeScript errors:
   - remove unused `FormEvent`
   - remove unused `Eye`
   - replace unsupported `ConfirmDialog` `children`/`description` usage.
3. Wire routes in `src/App.tsx`:
   - `/status` → `StatusLookupPage`
   - `/admin/organizer-desk` → `OrganizerDeskPage`
   - `/admin/areas`, `/admin/organizers`, `/admin/payments`, `/admin/revenue` as pages are created.
4. Update `PublicLayout.tsx`:
   - add “Check status”
   - make guest registration primary.
5. Update `AdminLayout.tsx`:
   - add Organizer Desk, Areas, Organizers, Payments, Revenue nav items with permission checks.
6. Create the missing admin pages:
   - Areas CRUD
   - Organizers CRUD + payment config
   - Payment review ledger
   - Area/tournament revenue report.
7. Add/verify styles for the new pages, especially `src/styles/registrations.css`.
8. Run full checks:
   - `npm.cmd run typecheck`
   - `npm.cmd test`
   - `npm.cmd run build`
9. E2E verify the full guest and organizer flows listed in section 3.4, including duplicate TrxID and RLS scoping tests.
10. Configure real per-organizer payment numbers in Supabase.
11. Keep public registration closed until payment details and reviewer access are confirmed.
12. Update `README.md`, `docs/SUPABASE_SETUP.md`, and `docs/DEPLOYMENT.md` to match the guest-first workflow and migrations through `0015`.
13. Commit and push the completed work to `main`, ensuring `portfolio/` remains excluded.
14. Deploy to Vercel and re-check Deployment Protection access.
15. Only after permission is granted:
    - create the requested project ZIP
    - push to GitHub
    - export the database schema/data appropriately
    - back up `.env` outside git in a secure location.

---

## Appendix — audit commands/evidence

Read-only checks performed for this report:

- `git status --short`
- `git branch --show-current`
- `git log -8 --oneline`
- `git remote -v`
- `git diff --stat`
- read `package.json`, `vite.config.ts`, `tsconfig*.json`, `.gitignore`, `.env.example`, `vercel.json`
- read/grep `README.md`, `docs/SUPABASE_SETUP.md`, `docs/DEPLOYMENT.md`
- read/grep migration files `0014` and `0015`
- read/grep key source files in `src/`
- `npm.cmd test` → 30/30 passed
- `npx.cmd tsc -p tsconfig.app.json --noEmit --incremental false --pretty false` → 4 errors reported

No project files were edited, deleted, committed, pushed, zipped, exported, or backed up during this audit other than creating `PROJECT_STATUS.md`.
