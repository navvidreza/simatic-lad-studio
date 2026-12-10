# Free hosting — deploy runbook (SIMATIC LAD Studio Mobile)

Cost: $0 / 0 تومان. No Arvan, no VPS, no paid account needed to start.

## Architecture

```
GitHub Pages (free)            Render free web service (free)
navvidreza.github.io/  ──API──▶ simatic-lad-studio-api.onrender.com
simatic-lad-studio/            /api/auth/*  /api/admin/*  /admin
   static Vite SPA                  │
   (projects stay in                ▼
   each device's localStorage)  store: data/accounts.json (default)
                                or Supabase Postgres (recommended)
```

- Frontend: static build of this repo. Login/sign-up call `VITE_API_URL`.
- Auth: navid/matin (built-in, always approved VIP admins) + signed-up
  users, who start `pending` and **cannot log in until approved** in
  `/admin`. Approval can set VIP and expiry (1/3/12 months).
- Sessions are stored (hashed) in the store, so a Render sleep/restart
  does not force re-login — unlike the old in-memory sessions.
- Projects: unchanged — per-device localStorage, never on the server.

## Known free-tier limits (do not promise Navid otherwise)

1. **Render free sleeps** after 15 min idle; first request after sleep
   takes ~30–60 s to wake. Login is the first request, so the first
   login of the day is slow.
2. **Render free has no persistent disk.** With the default file store,
   `data/accounts.json` is **lost on every restart/redeploy** — approved
   users would have to re-register and be re-approved. Mitigation: use
   Supabase (step 3, recommended before inviting anyone).
3. **Render free Postgres is NOT used** — its free database expires
   after 30 days.
4. **No email verification yet.** Sign-up shows "waiting for approval";
   no code is emailed. That is the same placeholder as before, now with
   real server-side approval behind it.
5. GitHub Pages serves the SPA at `/simatic-lad-studio/`; deep links
   (e.g. a bookmarked sub-route) redirect to the app root via 404.html.
   The app is a single-page app, so this is cosmetic.

## Step 0 — put this code in GitHub (parent, browser)

The working copy is `workspace/free-hosting/simatic-lad-studio-free/`.
It is NOT pushed yet. Push it to `navvidreza/simatic-lad-studio`
(main branch), replacing the Arvan-era content, or to a new branch and
merge after review. Keep `Dockerfile` (Arvan) in the repo — it is
unused by this route and harmless. Do NOT commit `.env` or `data/`
(they are gitignored).

## Step 1 — Render API service (parent, browser; Navid authorised sign-in)

1. Sign in to Render (GitHub sign-in with navid's GitHub account is
   the simplest; no card is needed for the free plan).
2. New → Web Service → connect repo `navvidreza/simatic-lad-studio`.
   Render detects `render.yaml`: name `simatic-lad-studio-api`,
   plan **free**, build `npm ci --legacy-peer-deps && npm run build`,
   start `node server.ts`, Node 24.
3. Create the service. Note its URL, e.g.
   `https://simatic-lad-studio-api.onrender.com`.
4. Check `https://<service>.onrender.com/api/health` → `{"ok":true,
   "store":"file", ...}`. The first load takes ~1 min (cold start).
5. Optional, for testing before Supabase: set env var `ADMIN_TOKEN`
   to a strong random string in Render → Environment (only needed if
   Navid cannot log in to /admin yet; normally navid/matin sessions
   are the admin auth). Never share it in chat.

## Step 2 — GitHub Pages (parent, browser)

1. Repo → Settings → Pages → Build and deployment → Source:
   **GitHub Actions**.
2. Settings → Secrets and variables → Actions → Variables → New:
   name `API_URL`, value the Render URL from step 1 (no trailing `/`).
3. Push to `main` (or re-run the `pages.yml` workflow). The site is
   `https://navvidreza.github.io/simatic-lad-studio/`.
4. Open it on a phone: splash → Login. Sign in as navid/matin with
   their existing passwords (unchanged). **The parent must NOT guess
   or enter Navid's password — Navid tests this himself.**

## Step 3 — Supabase, durable store (recommended; needs Navid)

No Supabase account/project exists yet. This step needs Navid (or the
parent, using Navid's authorised sign-in):

1. Create a **free** Supabase project (supabase.com, GitHub sign-in).
2. SQL Editor → paste and run `supabase/schema.sql` (creates
   `app_users` and `app_sessions`).
3. Project Settings → API → copy **Project URL** and the
   **service_role** key (secret — never put it in the frontend or git).
4. Render → service → Environment → add `SUPABASE_URL` and
   `SUPABASE_SERVICE_ROLE_KEY`, then redeploy.
5. Check `/api/health` → `"store":"supabase"`.
6. Existing file-store users do NOT migrate automatically. If anyone
   registered on the file store, they must re-register (or Navid
   creates them in /admin). Do this step BEFORE inviting users.

## Step 4 — custom domain varaholding.ir (optional; needs Navid)

Domain `varaholding.ir` was registered 2026-12-10 (IRNIC, 1 year).
It is in its 1–10 day IRNIC reservation period, so DNS cannot be
managed until it is released — do not attempt this step before then.

- Frontend: in the DNS panel for varaholding.ir add a CNAME from
  `@`/`www` to `navvidreza.github.io` (GitHub Pages custom-domain
  flow), then set the custom domain in the repo → Settings → Pages.
  Until then the Pages URL above is the live address.
- API: keep it on `*.onrender.com` (free SSL included). A custom
  API subdomain is possible later in Render → Custom Domains.

## Step 5 — approval flow test (Navid)

1. On the Pages site, Register with a test Gmail → screen says
   "Waiting for Approval".
2. Open `https://<render-service>/admin`, log in as navid → the
   test user is listed as `pending` → Approve (optionally VIP / expiry).
3. The test user can now sign in; before approval the same login
   returns "waiting for approval". Suspend/reject/expire block login.
4. Delete the test user in /admin afterwards.

## What was tested locally (2026-12-10, file store)

See `TEST-REPORT.md` in this folder for the exact commands and
results: `npm run build` passes; API health, sign-up → pending,
login-before-approval → 403 `pending_approval`, admin approve via
`ADMIN_TOKEN`, login-after-approval → 200, `/api/auth/me`, logout,
suspend → 403, static build served with `VITE_API_URL` set.
Built-in navid/matin login was NOT tested locally — their passwords
are not recorded anywhere and must not be guessed; Navid tests them
on the deployed site (step 2.4).

## What this build deliberately does NOT do

- Does not touch ArvanCloud, the Telegram bot PLC simulator, or any
  other AI Studio app.
- Does not change PLC logic (S_CU counter bug is still open, untouched).
- Does not modify the existing admin artifact `admin-panel-simatic-lad`
  (it keeps its own separate registry). The connected panel for this
  route is the API's own `/admin` page (server/admin.html).
- Does not send verification emails (no email provider is configured).
