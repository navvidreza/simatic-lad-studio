# Free hosting — deploy runbook (SIMATIC LAD Studio Mobile)

Cost: $0 / 0 تومان. No Arvan, no VPS, no paid account, **no credit card**.

## Architecture (chosen: everything on Vercel)

```
Vercel Hobby (free, no card) — one deployment, one origin
https://simatic-lad-studio.vercel.app/
  ├── dist/            static Vite SPA (projects stay in each device's localStorage)
  ├── /api/*          serverless functions (api/index.ts) — auth/admin API
  └── /admin           serverless function (api/admin.ts) — connected admin panel
                           │
                           ▼
                    Supabase Postgres (free)
                    app_users + app_sessions (supabase/schema.sql)
```

- Frontend and API share one origin, so no CORS is needed for the app
  itself. CORS is still configured for GitHub Pages / varaholding.ir
  in case the SPA is also served from there (see step 4).
- Auth: navid/matin (built-in, always approved VIP admins) + signed-up
  users, who start `pending` and **cannot log in until approved** in
  `/admin`. Approval can set VIP and expiry (1/3/12 months).
- Sessions are stored (hashed) in Supabase, so serverless cold starts
  never force re-login.
- Projects: unchanged — per-device localStorage, never on the server.

## Why Vercel, not Render

Render was the first choice, but it is **blocked**: on 2026-12-10 it
demanded a credit card on file for identity verification (temporary
$1 authorisation) before creating even a free service, and Navid has
no international card. Nothing was created on Render and no card was
entered. Vercel Hobby is free and needs no card; Navid already has a
Vercel account via Google sign-in (famlysmna@gmail.com, connected
2026-12-03, unused until now). `render.yaml` was deleted from this
repo — do not recreate it.

## Known free-tier limits (do not promise Navid otherwise)

1. **Vercel Hobby has no sleep** (unlike Render free): cold starts are
   ~1–3 s, not ~60 s. Serverless functions have a max duration
   (configured 30 s here — if Vercel ever rejects that value on Hobby,
   delete the `maxDuration` lines from vercel.json; the API calls are
   fast and do not need it).
2. **No persistent disk on serverless.** The file store
   (`data/accounts.json` locally) is **local-dev only** — on Vercel it
   lives in the OS temp dir and can vanish at any time. **Supabase
   (step 3) is required before inviting anyone**, otherwise approved
   users can disappear.
3. **No email verification yet.** Sign-up shows "waiting for approval";
   no code is emailed. That is the same placeholder as before, now with
   real server-side approval behind it.
4. Hobby limits are generous for this app (100 GB bandwidth/month);
   the user list is tiny (tens of accounts).

## Step 0 — put this code in GitHub (parent, browser)

The working copy is `workspace/free-hosting/simatic-lad-studio-free/`.
It is NOT pushed yet. Push it to `navvidreza/simatic-lad-studio`
(main branch). Changed vs the pushed Render version (HEAD 815f93b):

- NEW: `vercel.json`, `api/index.ts`, `api/admin.ts`, `server/app.ts`,
  `VERCEL-TEST-REPORT.md`
- CHANGED: `server.ts` (thin launcher), `server/store.ts` (Vercel
  temp-dir file store + warning), `src/config.ts` (comment),
  `.env.example`, `.github/workflows/pages.yml` (comments),
  `DEPLOY.md` (this file)
- DELETED: `render.yaml` (Render is blocked — do not restore it)

Keep `Dockerfile` (Arvan) in the repo — it is unused by this route
and harmless. Do NOT commit `.env` or `data/` (they are gitignored).

## Step 1 — Vercel project (parent, browser; Navid's Google sign-in)

1. Sign in to Vercel (vercel.com) with **Google, famlysmna@gmail.com**
   — Navid's existing account. No card is asked for on Hobby.
2. Add New → Project → Import Git Repository →
   `navvidreza/simatic-lad-studio`. Framework Preset should detect
   **Vite**; `vercel.json` already sets the build command
   (`npm ci --legacy-peer-deps && npm run build`) and output
   directory (`dist`). No environment variables are needed for the
   first deploy.
3. Deploy. Note the production URL — expected
   `https://simatic-lad-studio.vercel.app` (the exact subdomain
   depends on the project name Vercel assigns; use the real one).
4. Check `https://<your-app>.vercel.app/api/health` →
   `{"ok":true,"store":"file",...}` (store is `file` until step 3).
   Open the site: splash → Login.

## Step 2 — first smoke test (parent, browser)

1. Open the Vercel URL on a phone: splash → Login.
2. Sign in as navid/matin with their existing passwords (unchanged).
   **The parent must NOT guess or enter Navid's password — Navid
   tests this himself.**
3. In Menu → Admin Panel (only navid/matin see this tab) → open the
   panel; it should load the summary (0 users until someone signs up).

## Step 3 — Supabase, durable store (REQUIRED; needs Navid)

No Supabase account/project exists yet. This step needs Navid (or the
parent, using Navid's authorised sign-in):

1. Create a **free** Supabase project (supabase.com, GitHub sign-in).
2. SQL Editor → paste and run `supabase/schema.sql` (creates
   `app_users` and `app_sessions`).
3. Project Settings → API → copy **Project URL** and the
   **service_role** key (secret — never put it in the frontend or git).
4. Vercel → project → Settings → Environment Variables → add
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, then redeploy
   (Deployments → ⋯ → Redeploy).
5. Check `/api/health` → `"store":"supabase"`.
6. Existing file-store users do NOT migrate automatically. If anyone
   registered before this step, they must re-register (or Navid
   creates them in /admin). Do this step BEFORE inviting users.

## Step 4 — GitHub Pages (optional fallback; parent, browser)

Only if Navid also wants the Pages address. The Vercel URL already
serves the whole app, so this is optional.

1. Repo → Settings → Pages → Build and deployment → Source:
   **GitHub Actions**.
2. Settings → Secrets and variables → Actions → Variables → New:
   name `API_URL`, value the Vercel URL from step 1 (no trailing `/`).
3. Push to `main` (or re-run the `pages.yml` workflow). The site is
   `https://navvidreza.github.io/simatic-lad-studio/`.
4. CORS already allows `navvidreza.github.io` to call the Vercel API.

## Step 5 — custom domain varaholding.ir (optional; needs Navid)

Domain `varaholding.ir` was registered 2026-12-10 (IRNIC, 1 year).
It is in its 1–10 day IRNIC reservation period, so DNS cannot be
managed until it is released — do not attempt this step before then.

- Vercel → project → Settings → Domains → add `varaholding.ir`
  (and `www.varaholding.ir`), then set the DNS records Vercel shows
  (A / CNAME) in the domain panel. Vercel provisions free SSL.
- CORS already allows `varaholding.ir` and `www.varaholding.ir`.

## Step 6 — approval flow test (Navid)

1. On the Vercel site, Register with a test Gmail → screen says
   "Waiting for Approval".
2. Open `https://<your-app>.vercel.app/admin`, log in as navid → the
   test user is listed as `pending` → Approve (optionally VIP / expiry).
3. The test user can now sign in; before approval the same login
   returns "waiting for approval". Suspend/reject/expire block login.
4. Delete the test user in /admin afterwards.

## What was tested locally (2026-12-10, file store)

See `VERCEL-TEST-REPORT.md` in this folder for the exact commands and
results: `npm run build` passes; the Vercel entry points
(`api/index.ts`, `api/admin.ts`) were exercised through a local
harness mimicking Vercel routing — health, sign-up → pending,
login-before-approval → 403 `pending_approval`, admin approve via
`ADMIN_TOKEN`, login-after-approval → 200, `/api/auth/me`, logout,
suspend → 403, session surviving a server restart, `/admin` page 200,
CORS allowing the Vercel + GitHub Pages origins and blocking an
unrelated origin. The local launcher (`server.ts`, production mode)
was also verified serving the built SPA + API. Built-in navid/matin
login was NOT tested locally — their passwords are not recorded
anywhere and must not be guessed; Navid tests them on the deployed
site (step 2.2). The Supabase store was type-checked only (no
Supabase project exists yet) — smoke-test it after step 3
(`/api/health` should report `"store":"supabase"`).

## What this build deliberately does NOT do

- Does not touch ArvanCloud, Render, the Telegram bot PLC simulator,
  or any other AI Studio app.
- Does not change PLC logic (S_CU counter bug is still open, untouched).
- Does not modify the existing admin artifact `admin-panel-simatic-lad`
  (it keeps its own separate registry). The connected panel for this
  route is the API's own `/admin` page (server/admin.html).
- Does not send verification emails (no email provider is configured).
