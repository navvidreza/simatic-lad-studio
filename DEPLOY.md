# Free hosting — deploy runbook (SIMATIC LAD Studio Mobile)

Cost: $0 / 0 تومان. No Arvan, no VPS, no paid account, **no credit card,
no phone/SMS verification**.

## Architecture (chosen: everything on Netlify)

```
Netlify Free (no card, no phone check) — one deployment, one origin
https://simatic-lad-studio.netlify.app/
  ├── dist/            static Vite SPA (projects stay in each device's localStorage)
  ├── /api/*          serverless function (netlify/functions/api.ts) — auth/admin API
  └── /admin           serverless function (netlify/functions/admin.ts) — connected admin panel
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

## Why Netlify, not Render or Vercel

- **Render is blocked** (2026-12-10): it demands a credit card on file
  for identity verification (temporary $1 authorisation) before creating
  even a free service, and Navid has no international card. Nothing was
  created on Render and no card was entered.
- **Vercel is blocked** (2026-12-10): its login SMS verification does
  not accept Iranian phone numbers; no project was created. The Vercel
  route files (`vercel.json`, `api/`) are still in the repo as a fallback
  — do not delete them, and do not try Vercel again until the phone
  issue is resolved.
- **Netlify Free is $0 forever** (300 credits/month, auto-recharge
  disabled by default — verified on netlify.com/pricing, 2026-12-10):
  sign-up with GitHub needs **no credit card and no phone/SMS
  verification** (email verification only). Caveat from Netlify's own
  support forum: an account can be flagged as spam by Netlify's
  anti-fraud system and then asked for Stripe ID verification — that is
  not a routine signup step, but if it happens Navid must complete it
  himself or contact Netlify support; there is no workaround from here.

## Known free-tier limits (do not promise Navid otherwise)

1. **No persistent disk on serverless.** The file store
   (`data/accounts.json` locally) is **local-dev only** — on Netlify it
   lives in the OS temp dir and can vanish at any time. **Supabase
   (step 3) is required before inviting anyone**, otherwise approved
   users can disappear.
2. **Netlify Functions on the free plan have a 10 s execution limit.**
   The API calls are fast (single Supabase/PostgREST round-trips), so
   this is fine; a slow Supabase cold start on the very first request
   after idle could in theory approach it — if a request ever times out,
   retry once.
3. **No email verification yet.** Sign-up shows "waiting for approval";
   no code is emailed. That is the same placeholder as before, now with
   real server-side approval behind it.
4. Free-plan credits (300/month) cover this app easily: the user list
   is tiny (tens of accounts) and logins are infrequent.

## Step 0 — put this code in GitHub (parent, browser)

The working copy is `workspace/free-hosting/simatic-lad-studio-free/`.
It is NOT pushed yet. Push it to `navvidreza/simatic-lad-studio`
(main branch). Changed vs the pushed Vercel version
(commits 94e398c/a7ffb1c/a2131f2/7e2ed01/39d7c73):

- NEW: `netlify.toml`, `netlify/functions/api.ts`,
  `netlify/functions/admin.ts`, `NETLIFY-TEST-REPORT.md`
- CHANGED: `server/app.ts` (CORS: Netlify origin added; /admin file
  lookup tries several locations), `server/store.ts` (serverless
  detection: NETLIFY/AWS_LAMBDA_FUNCTION_NAME), `src/config.ts`
  (comment), `.env.example`, `DEPLOY.md` (this file)
- CHANGED: `package.json` + `package-lock.json`
  (new dependency `serverless-http` — wraps the Express app for
  Netlify Functions)

Keep `vercel.json`, `api/` (Vercel fallback) and `Dockerfile` (Arvan)
in the repo — they are unused by this route and harmless. Do NOT
commit `.env` or `data/` (they are gitignored).

## Step 1 — Netlify project (parent, browser; Navid's GitHub sign-in)

1. Sign in to Netlify (netlify.com) with **GitHub, navvidreza** — the
   free account. No card is asked for; no phone/SMS step exists at
   signup (only email verification if asked).
2. Add new project → Import an existing project → GitHub →
   `navvidreza/simatic-lad-studio`. `netlify.toml` already sets the
   build command (`npm ci --legacy-peer-deps && npm run build`) and
   publish directory (`dist`). No environment variables are needed for
   the first deploy.
3. Deploy. Note the production URL — Netlify assigns a random name
   unless the site name is set; set it to `simatic-lad-studio` in
   Site settings → Site details → Change site name, so the URL is
   `https://simatic-lad-studio.netlify.app` (the CORS default in
   `server/app.ts` already allows exactly that origin; if a different
   name is kept, add it to `CORS_ORIGINS` in the Netlify env vars).
4. Check `https://<your-app>.netlify.app/api/health` →
   `{"ok":true,"store":"file",...}` (store is `file` until step 3).
   Open the site: splash → Login.

## Step 2 — first smoke test (parent, browser)

1. Open the Netlify URL on a phone: splash → Login.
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
4. Netlify → project → Site settings → Environment variables → add
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, then redeploy
   (Deploys → Trigger deploy → Deploy site).
5. Check `/api/health` → `"store":"supabase"`.
6. Existing file-store users do NOT migrate automatically. If anyone
   registered before this step, they must re-register (or Navid
   creates them in /admin). Do this step BEFORE inviting users.

## Step 4 — GitHub Pages (optional fallback; parent, browser)

Only if Navid also wants the Pages address. The Netlify URL already
serves the whole app, so this is optional.

1. Repo → Settings → Pages → Build and deployment → Source:
   **GitHub Actions**.
2. Settings → Secrets and variables → Actions → Variables → New:
   name `API_URL`, value the Netlify URL from step 1 (no trailing `/`).
3. Push to `main` (or re-run the `pages.yml` workflow). The site is
   `https://navvidreza.github.io/simatic-lad-studio/`.
4. CORS already allows `navvidreza.github.io` to call the Netlify API.

## Step 5 — custom domain varaholding.ir (optional; needs Navid)

Domain `varaholding.ir` was registered 2026-12-10 (IRNIC, 1 year).
It is in its 1–10 day IRNIC reservation period, so DNS cannot be
managed until it is released — do not attempt this step before then.

- Netlify → project → Domain management → Add a domain →
  `varaholding.ir` (and `www.varaholding.ir`), then set the DNS
  records Netlify shows in the domain panel. Netlify provisions free SSL.
- CORS already allows `varaholding.ir` and `www.varaholding.ir`.

## Step 6 — approval flow test (Navid)

1. On the Netlify site, Register with a test Gmail → screen says
   "Waiting for Approval".
2. Open `https://<your-app>.netlify.app/admin`, log in as navid → the
   test user is listed as `pending` → Approve (optionally VIP / expiry).
3. The test user can now sign in; before approval the same login
   returns "waiting for approval". Suspend/reject/expire block login.
4. Delete the test user in /admin afterwards.

## What was tested locally (2026-12-10, file store)

See `NETLIFY-TEST-REPORT.md` in this folder for the exact commands and
results: `npm run build` passes; the Netlify function entries
(`netlify/functions/api.ts`, `netlify/functions/admin.ts`) were
exercised through a local harness mimicking Netlify routing (both the
redirect path `/api/...` and the direct function path
`/.netlify/functions/api/...`) — health, sign-up → pending,
login-before-approval → 403 `pending_approval`, admin approve via
`ADMIN_TOKEN`, login-after-approval → 200, `/api/auth/me`, logout,
suspend → 403, session surviving a function-instance restart,
`/admin` page 200, CORS allowing the Netlify + GitHub Pages origins
and blocking an unrelated origin. The local launcher (`server.ts`,
production mode) was also verified serving the built SPA + API.
Built-in navid/matin login was NOT tested locally — their passwords
are not recorded anywhere and must not be guessed; Navid tests them
on the deployed site (step 2.2). The Supabase store was type-checked
only (no Supabase project exists yet) — smoke-test it after step 3
(`/api/health` should report `"store":"supabase"`).

## What this build deliberately does NOT do

- Does not touch ArvanCloud, Render, Vercel, the Telegram bot PLC
  simulator, or any other AI Studio app.
- Does not change PLC logic (S_CU counter bug is still open, untouched).
- Does not modify the existing admin artifact `admin-panel-simatic-lad`
  (it keeps its own separate registry). The connected panel for this
  route is the API's own `/admin` page (server/admin.html).
- Does not send verification emails (no email provider is configured).

## APK (Android, debug) — GitHub Actions

Local Gradle builds do not work in the sandbox (daemon TCP loopback is
intercepted), so the APK is built by GitHub Actions, free on the public repo.

1. Make sure `.github/workflows/android-build.yml` and
   `capacitor.config.json` are in the repo (uploaded with this source).
2. Repo → Actions → "Build Android APK (debug)" → Run workflow (it also
   triggers on pushes that change `src/**`).
3. Download artifact `simatic-lad-studio-debug-apk` → `app-debug.apk`.
4. On the phone: allow "Install unknown apps", install. App id
   `com.navvidreza.simaticlad`. navid/matin log in offline (no server
   needed) via `src/engine/offlineAuth.ts`; projects stay on the phone.
