# Deploying to Vercel

Tournament Pro is a static Vite frontend backed by Supabase. GitHub stores the code; Vercel builds and serves it. The database migrations and Supabase Auth settings must already be configured in your Supabase project—deploying the frontend does not apply migrations.

Vercel does not offer FTP or zip-file upload. You can either deploy this folder directly with the **Vercel CLI** (no GitHub needed) or connect a GitHub repository for automatic deploys. Both options use the same `vercel.json` SPA rewrite and the same environment variables.

## Option A — Deploy directly from this folder (no GitHub)

### 1. Deploy from the project folder

```powershell
cd "C:\Users\Hossen\Documents\Default Project"
npx.cmd vercel
```

First time it will ask you to log in in the browser, then ask a few setup questions:

- **Set up and deploy?** Yes
- **Which scope?** Your account
- **Link to an existing project?** No for the first deploy
- **Project name?** e.g. `tournament-pro`
- **Directory?** `.` / current folder
- **Override build settings?** No — `vercel.json` already sets Vite, `npm run build` and `dist`

This creates a preview deployment and prints its URL.

### 2. Add environment variables

Use the Vercel dashboard (**Project Settings → Environment Variables**) or the CLI:

```powershell
npx.cmd vercel env add VITE_SUPABASE_URL production
npx.cmd vercel env add VITE_SUPABASE_ANON_KEY production
npx.cmd vercel env add VITE_PUBLIC_APP_URL production
npx.cmd vercel env add VITE_ENABLE_GOOGLE_SIGNIN production
```

Repeat with `preview` instead of `production` if you want preview deploys to work too. Copy the values from your local `.env`. Use the **anon publishable** key only—never `service_role`.

For `VITE_PUBLIC_APP_URL`, use the live URL Vercel gave you, for example `https://tournament-pro.vercel.app`. Invitation links are built from this value.

### 3. Publish to production

```powershell
npx.cmd vercel --prod
```

Vercel rebuilds with the new environment variables and prints the final production URL. If you changed `VITE_PUBLIC_APP_URL` after the first deploy, run `npx.cmd vercel --prod` once more.

### 4. Later updates

There is no automatic deploy with this option. After changing code, run:

```powershell
npx.cmd vercel --prod
```

## Option B — GitHub auto-deploy

### 1. Push this folder to a new GitHub repository

Create an **empty** repository on GitHub first (no README, `.gitignore` or license), then run:

```powershell
cd "C:\Users\Hossen\Documents\Default Project"
git init
git add .
git commit -m "Tournament Pro initial release"
git branch -M main
git remote add origin https://github.com/<your-username>/<repo-name>.git
git push -u origin main
```

`.env`, `dist`, `.vercel`, `node_modules` and `*.tsbuildinfo` are already ignored. Never commit `.env` or a `service_role` key.

### 2. Import the repository in Vercel

1. Open <https://vercel.com/new> and choose **Add New → Project**.
2. Import the GitHub repository you just pushed.
3. Use these settings:
   - **Framework Preset:** Vite
   - **Root Directory:** `.` (leave as the repository root)
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Add the environment variables below, then click **Deploy**.

### 3. Environment variables

| Name | Example | Notes |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` | Copy from Supabase → Project Settings → API. |
| `VITE_SUPABASE_ANON_KEY` | `sb_publishable_...` | Use the publishable anon key only. Never use `service_role`. |
| `VITE_PUBLIC_APP_URL` | `https://<your-app>.vercel.app` | Final public URL; invitation links are built from it. |
| `VITE_ENABLE_GOOGLE_SIGNIN` | `false` | Keep false until real Google OAuth credentials are configured. |

Vite embeds these values at **build time**. After adding or changing them, run **Redeploy** from the Vercel dashboard.

### 4. Later updates

```powershell
git add .
git commit -m "Describe your change"
git push
```

Vercel rebuilds automatically.

## Supabase Auth settings (both options)

In Supabase Dashboard → **Authentication → URL Configuration**:

- **Site URL:** your final live URL
- **Redirect URLs:** keep `http://localhost:5173/**` for development and add:
  - `https://<your-app>.vercel.app/**`
  - your custom domain with `/**` if you use one

Also confirm **Authentication → Providers → Email** is enabled. Invite-only staff sign-in uses email/password; public visitors need no account.

## First-deploy checklist

- Open `/`, `/register`, `/status`, `/live`, `/tournaments` and `/admin` directly—no 404 on refresh.
- Sign in with an invited staff account. Change the seeded admin password before going public.
- Create an invitation and confirm the link uses the live `VITE_PUBLIC_APP_URL`.
- Apply migrations through `0015_organizer_scope_hardening.sql` before enabling registration. Configure real organiser payment numbers in **Admin → Organizers** and assign each tournament an organiser.
- Verify the full guest path without signing in: submit a test registration, copy the Registration ID, look it up at `/status`, approve it in **Admin → Payment ledger**, then refresh `/status` and confirm the status changes.
- Check **Admin → Organizer desk**, **Admin → Areas**, **Admin → Organizers**, **Admin → Payments** and **Admin → Revenue** for the signed-in role.
- Verify public tournaments, teams, logos, fixtures, live scores and event timelines without signing in.
- Check the browser console for errors.

## Custom domain (optional)

1. Add the domain in Vercel → **Settings → Domains**.
2. Update `VITE_PUBLIC_APP_URL` to the custom domain and redeploy.
3. Update Supabase **Site URL** and **Redirect URLs** to the custom domain.

## Database changes

If a code change depends on a new database migration, apply that migration in the Supabase SQL Editor first, then deploy the frontend. The frontend deploy does not modify the database.
