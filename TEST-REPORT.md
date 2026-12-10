# Test report — free-hosting build (2026-12-10)

> NOTE (2026-12-10): the Render route documented below is SUPERSEDED.
> Render demanded a credit card even for the free plan, and Navid has
> no international card — see `VERCEL-TEST-REPORT.md` and `DEPLOY.md`
> for the Vercel (no-card) build, which is the current route. This file
> is kept as the record of the Render-era local tests.

Working copy: `workspace/free-hosting/simatic-lad-studio-free/`
Source: AI Studio export 2026-12-09 22:47 (`workspace/arvan-deploy/simatic-lad-studio-latest/`).
All tests run locally on this VM, Node v24.22.1, file store.
Test server: `NODE_ENV=production PORT=3101 node server.ts`
(`ADMIN_TOKEN=test-admin-token-xyz` for admin tests only; deleted
afterwards, never committed. Test user `testuser@gmail.com` deleted
with `data/`; no test secrets remain in the tree.)

## Build

| Check | Result |
|---|---|
| `npm install --legacy-peer-deps` | PASS (plain `npm install` still fails on the vite/esbuild peer conflict, as in the Arvan build) |
| `npx tsc --noEmit` | PASS, no errors |
| `VITE_API_URL=https://simatic-lad-studio-api.onrender.com VITE_BASE_PATH=/simatic-lad-studio/ npm run build` | PASS (758 ms). `dist/index.html` uses `/simatic-lad-studio/assets/...`; built JS contains the Render API URL. |

## API flow (curl, port 3101)

| # | Test | Result |
|---|---|---|
| 1 | `GET /api/health` | 200 `{"ok":true,"store":"file"}` |
| 2 | `GET /` (SPA root, prod) | 200, serves built `dist/index.html` |
| 3 | `GET /admin` | 200, connected admin panel page |
| 4 | `POST /api/auth/signup` test user | 201 `{"status":"pending"}` |
| 5 | Duplicate sign-up (same Gmail) | 200, "already received; waiting for approval" |
| 6 | Login before approval | **403** `pending_approval` — cannot log in |
| 7 | `GET /api/admin/users` without auth | **403** "Admin access required" |
| 8 | `GET /api/admin/summary` with `X-Admin-Token` | 200, `total:1, pending:1` |
| 9 | Approve via admin (VIP + 3 months) | 200, `status:approved, isVip:true`, `expiresAt` set ~90 days out |
| 10 | Login after approval | 200, token (64 hex chars), `isVip:true` |
| 11 | `GET /api/auth/me` with token | 200, correct username + VIP |
| 12 | Login with wrong password | 401 |
| 13 | Suspend via admin, then login | **403** `suspended` |
| 14 | Reactivate, login again | 200 |
| 15 | Logout, then `/api/auth/me` with old token | 401 "Session expired" |
| 16 | **Restart server, then `/api/auth/me` with a pre-restart token** | **200 — session survives restart** (persisted hashed token in store; fixes the old in-memory-session Render problem) |
| 17 | CORS preflight from `https://navvidreza.github.io` | 204, `Access-Control-Allow-Origin` reflected |
| 18 | CORS from `https://evil.example.com` (default allow-list) | No `Access-Control-Allow-Origin` — blocked |
| 19 | CORS from `https://varaholding.ir` | Allowed |

## Unchanged (verified by diff against the source copy)

- `src/engine/` identical — PLC logic untouched, **S_CU bug unchanged**.
- `src/index.css` identical — grey-black theme + `#22C55E` (RUN / energised / ON I/O) intact.
- `src/App.tsx`: `isRunning` still defaults to `false` — projects still start STOPPED. Only change is the logout fetch going through `apiUrl()`.

## Changed files (only these)

`server.ts` (auth/admin API, CORS, persisted sessions), `server/store.ts`
(file + Supabase stores), `server/admin.html` (connected admin panel),
`src/config.ts` (API base URL), `src/components/LoginScreen.tsx`
(server sign-up + approval gating), `src/App.tsx` (logout URL),
`src/types/plc.ts` (`pending_approval` status), `vite.config.ts`
(configurable base path), `render.yaml`, `.github/workflows/pages.yml`,
`supabase/schema.sql`, `.env.example`, `.gitignore` (+`data/`),
`public/404.html`, `DEPLOY.md`, this file.

## NOT tested (needs the parent / Navid — see DEPLOY.md)

- **Built-in navid/matin login was NOT tested.** Their passwords are
  not recorded anywhere and were not guessed. Navid tests them on the
  deployed site.
- **No live deployment exists yet.** Nothing was pushed to GitHub,
  nothing was created on Render, Supabase, or GitHub Pages (live
  browser work is the parent agent's job; this subagent cannot use a
  browser). `render.yaml` and `pages.yml` are prepared but unexecuted.
- **Supabase store code is untested end-to-end** — no Supabase
  project exists yet, so the `SupabaseStore` class was type-checked
  only (`tsc` passes). It must be smoke-tested after step 3 of
  DEPLOY.md (`/api/health` should report `"store":"supabase"`).
- **No real-phone / browser test** of the Pages SPA (login screen
  rendering, splash, RUN/STOP). The built JS was verified to contain
  the API URL and base path only.
- Email verification is still not connected (no provider configured).
