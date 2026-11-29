# Deploying to Vercel from GitHub

Tournament Pro is a static Vite frontend backed by Supabase. GitHub stores the code; Vercel builds and serves it. The database migrations and Supabase Auth settings must already be configured in your Supabase project—deploying the frontend does not apply migrations.

## 1. Push this folder to a new GitHub repository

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

`.env`, `dist`, `node_modules` and `*.tsbuildinfo` are already ignored. Never commit `.env` or a `service_role` key.

## 2. Import the repository in Vercel

1. Open <https://vercel.com/new> and choose **Add New → Project**.
2. Import the GitHub repository you just pushed.
3. Use these settings:
   - **Framework Preset:** Vite
   - **Root Directory:** `.` (leave as the repository root)
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Click **Deploy**.

`vercel.json` already includes an SPA rewrite to `index.html`, so direct links such as `/live`, `/admin`, `/admin/matches/:id/control` and `/invite?token=...` work after refresh.

## 3. Add environment variables in Vercel

Go to **Project Settings → Environment Variables** and add these for **Production** and **Preview**:

| Name | Example | Notes |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` | Copy from Supabase → Project Settings → API. |
| `VITE_SUPABASE_ANON_KEY` | `sb_publishable_...` | Use the publishable anon key only. Never use `service_role`. |
| `VITE_PUBLIC_APP_URL` | `https://<your-app>.vercel.app` | Final public URL; invitation links are built from it. |
| `VITE_ENABLE_GOOGLE_SIGNIN` | `false` | Keep false until real Google OAuth credentials are configured. |

Vite embeds these values at **build time**. After adding or changing them, run **Redeploy** from the Vercel dashboard.

## 4. Configure Supabase Auth for the live URL

In Supabase Dashboard → **Authentication → URL Configuration**:

- **Site URL:** `https://<your-app>.vercel.app`
- **Redirect URLs:** keep `http://localhost:5173/**` for development and add:
  - `https://<your-app>.vercel.app/**`
  - your custom domain with `/**` if you use one

Also confirm **Authentication → Providers → Email** is enabled. Invite-only staff sign-in uses email/password; public visitors need no account.

## 5. First-deploy checklist

- Open `/`, `/live`, `/tournaments` and `/admin` directly—no 404 on refresh.
- Sign in with an invited staff account. Change the seeded admin password before going public.
- Create an invitation and confirm the link uses the live `VITE_PUBLIC_APP_URL`.
- Verify public tournaments, teams, logos, fixtures, live scores and event timelines without signing in.
- Check the browser console for errors.

## 6. Custom domain (optional)

1. Add the domain in Vercel → **Settings → Domains**.
2. Update `VITE_PUBLIC_APP_URL` to the custom domain and redeploy.
3. Update Supabase **Site URL** and **Redirect URLs** to the custom domain.

## 7. Later updates

```powershell
git add .
git commit -m "Describe your change"
git push
```

Vercel rebuilds automatically. If a change depends on a new database migration, apply that migration in the Supabase SQL Editor first, then push the frontend code.
