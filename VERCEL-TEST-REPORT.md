# Test report — Vercel (no-card) build (2026-12-10)

Working copy: `workspace/free-hosting/simatic-lad-studio-free/`
Source: the Render-era free-hosting build in the same folder (pushed to
GitHub HEAD 815f93b), adapted for Vercel. All tests run locally on this
VM, Node v24.22.1, file store. (`vercel dev` was NOT run — no Vercel
CLI login exists here; the Vercel entry points were exercised through
a local harness that mimics Vercel routing: `/api/*` → `api/index.ts`,
`/admin` → `api/admin.ts`. Vercel's own routing/rewrites from
`vercel.json` are declarative and must be confirmed on first deploy
by the `/api/health` check in DEPLOY.md step 1.4.)

Test harness: `ADMIN_TOKEN=test-admin-token-xyz npx tsx
harness-vercel-test.mts` (temporary file, deleted afterwards) on port
3102. Test user `testuser@gmail.com` deleted with `data/`; no test
secrets remain in the tree.

## Build

| Check | Result |
|---|---|
| `npm install --legacy-peer-deps` | PASS (plain `npm install` still fails on the vite/esbuild peer conflict, as before) |
| `npx tsc --noEmit` | PASS, no errors (covers `api/index.ts`, `api/admin.ts`, `server/app.ts`) |
| `npm run build` (same-origin, `VITE_API_URL` unset) | PASS (1.01 s). `dist/index.html` + assets built; built JS contains **no** `onrender.com` URL and **no** baked-in Vercel URL (same-origin, as intended) |

## API flow via the Vercel entry points (curl, port 3102)

| # | Test | Result |
|---|---|---|
| 1 | `GET /api/health` | 200 `{"ok":true,"store":"file"}` |
| 2 | `GET /admin` (via `api/admin.ts`) | 200 `text/html` — connected admin panel |
| 3 | `POST /api/auth/signup` test user | 201 `{"status":"pending"}` |
| 4 | Duplicate sign-up (same Gmail) | 200, "already received; waiting for approval" |
| 5 | Login before approval | **403** `pending_approval` — cannot log in |
| 6 | `GET /api/admin/users` without auth | **403** "Admin access required" |
| 7 | `GET /api/admin/summary` with `X-Admin-Token` | 200, `total:1, pending:1` |
| 8 | Approve via admin (VIP + 3 months) | 200, `status:approved, isVip:true`, `expiresAt` ~90 days out |
| 9 | Login after approval | 200, token (64 hex chars), `isVip:true` |
| 10 | `GET /api/auth/me` with token | 200, correct username + VIP |
| 11 | Login with wrong password | 401 |
| 12 | Suspend via admin, then login | **403** `suspended` |
| 13 | Reactivate, login again | 200 |
| 14 | Logout, then `/api/auth/me` with old token | 401 "Session expired" |
| 15 | **Restart harness, then `/api/auth/me` with a pre-restart token** | **200 — session survives restart** (persisted hashed token in store) |
| 16 | CORS preflight from `https://navvidreza.github.io` | 204, `Access-Control-Allow-Origin` reflected |
| 17 | CORS preflight from `https://simatic-lad-studio.vercel.app` | 204, `Access-Control-Allow-Origin` reflected (caught a real bug during testing: the Vercel origin was missing from the default allow-list in the first draft; fixed and re-tested) |
| 18 | CORS from `https://evil.example.com` | No `Access-Control-Allow-Origin` — blocked |

## Local launcher (`server.ts`, production mode, port 3103)

| Check | Result |
|---|---|
| `GET /api/health` | 200 `{"ok":true,"store":"file"}` |
| `GET /` (built SPA from `dist/`) | 200 |
| `GET /admin` | 200 |

## Unchanged (verified by diff against the AI Studio source copy)

- `src/engine/` identical to `workspace/arvan-deploy/simatic-lad-studio-latest/src/engine/` — PLC logic untouched, **S_CU bug unchanged**.
- `src/index.css` identical — grey-black theme + `#22C55E` (RUN / energised / ON I/O) intact.
- `src/App.tsx`: `isRunning` still defaults to `false` — projects still start STOPPED.
- `src/components/MenuDrawer.tsx`: Admin Panel tab (navid/matin only, links to `/admin`) still present.

## Changed files (vs the pushed Render version, HEAD 815f93b)

`vercel.json` (NEW — Vite build, `dist` output, `api/*` functions,
`/admin` rewrite, SPA fallback), `api/index.ts` (NEW — Vercel entry
for `/api/*`), `api/admin.ts` (NEW — Vercel entry for `/admin`),
`server/app.ts` (NEW — Express app factory extracted from `server.ts`),
`server.ts` (thin launcher only), `server/store.ts` (file store on
Vercel uses the OS temp dir + loud warning; Supabase now documented
as REQUIRED on Vercel), `src/config.ts` (comment), `.env.example`,
`.github/workflows/pages.yml` (comments), `DEPLOY.md` (Vercel runbook),
this file. DELETED: `render.yaml` (Render is blocked — card required).

## NOT tested (needs the parent / Navid — see DEPLOY.md)

- **No live Vercel deployment exists yet.** Nothing was pushed to
  GitHub, nothing was created on Vercel or Supabase (live browser work
  is the parent agent's job; this subagent cannot use a browser).
  `vercel.json` is prepared but unexecuted; confirm the first deploy
  with the `/api/health` check.
- **Built-in navid/matin login was NOT tested.** Their passwords are
  not recorded anywhere and were not guessed. Navid tests them on the
  deployed site.
- **Supabase store code is untested end-to-end** — no Supabase project
  exists yet, so `SupabaseStore` was type-checked only (`tsc` passes).
  It must be smoke-tested after DEPLOY.md step 3 (`/api/health`
  should report `"store":"supabase"`).
- **No real-phone / browser test** of the Vercel SPA (login screen
  rendering, splash, RUN/STOP). The built JS was verified to contain
  no absolute API URL (same-origin) only.
- Email verification is still not connected (no provider configured).
