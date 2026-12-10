# Test report — Netlify build (2026-12-10)

Working copy: `workspace/free-hosting/simatic-lad-studio-free/`
Source: AI Studio export 2026-12-09 22:47 (`workspace/arvan-deploy/simatic-lad-studio-latest/`).
All tests run locally on this VM, Node v24.22.1, file store.
Test harness: `/tmp/netlify-harness.ts` (invokes `netlify/functions/api.ts`
and `netlify/functions/admin.ts` with mock Lambda events, mimicking
Netlify routing — both the redirect path `/api/...` and the direct
function path `/.netlify/functions/api/...`).
`ADMIN_TOKEN=test-admin-token-xyz` for admin tests only; deleted
afterwards with `data/`; no test secrets remain in the tree.

## Build

| Check | Result |
|---|---|
| `npm install --legacy-peer-deps` (adds `serverless-http`) | PASS |
| `npx tsc --noEmit` (covers `netlify/functions/*.ts`, `server/app.ts`) | PASS, no errors |
| `npm run build` | PASS (635 ms). Built JS contains **no** `onrender.com` URL and no baked-in Netlify URL — same-origin as intended. |
| esbuild bundle of `netlify/functions/api.ts` + `admin.ts` (`--format=cjs`, as Netlify bundles CJS functions) | PASS (1.2 MB bundle each). See "CJS bundling" below. |

## API flow (harness, phase 1)

| # | Test | Result |
|---|---|---|
| 1 | `GET /api/health` (redirect path) | 200 `{"ok":true,"store":"file"}` |
| 2 | `GET /.netlify/functions/api/health` (direct function path) | 200 — path normalisation works |
| 3 | `GET /admin` | 200, HTML, contains «پنل مدیریت» |
| 4 | `POST /api/auth/signup` test user | 201 `{"status":"pending"}` |
| 5 | Duplicate sign-up (same Gmail) | 200, "already received; waiting for approval" |
| 6 | Login before approval | **403** `pending_approval` — cannot log in |
| 7 | `GET /api/admin/users` without auth | **403** "Admin access required" |
| 8 | `GET /api/admin/summary` with `X-Admin-Token` | 200, `total:1, pending:1` |
| 9 | List users | 200, 1 user |
| 10 | Approve via admin (VIP + 3 months) | 200, `status:approved, isVip:true`, `expiresAt` set ~90 days out |
| 11 | Login after approval | 200, token (64 hex chars), `isVip:true` |
| 12 | `GET /api/auth/me` with token | 200, correct username + VIP |
| 13 | Login with wrong password | 401 |
| 14 | Suspend via admin, then login | **403** `suspended` |
| 15 | Reactivate, login again | 200 |
| 16 | Logout, then `/api/auth/me` with old token | 401 "Session expired" |
| 17 | **Phase 2 (fresh process = new function instance), `/api/auth/me` with a pre-restart token** | **200 — session survives restart** (persisted hashed token in store) |
| 18 | CORS preflight from `https://simatic-lad-studio.netlify.app` | 204, `Access-Control-Allow-Origin` reflected |
| 19 | CORS from `https://evil.example.com` | No `Access-Control-Allow-Origin` — blocked |
| 20 | CORS from `https://navvidreza.github.io` | Allowed |

## CJS bundling (the risky part — found and fixed during testing)

Netlify Functions in this repo are bundled as **CJS** (see
`netlify/functions/package.json`, `{"type":"commonjs"}`), because
`serverless-http` uses a dynamic `require()` that breaks under esbuild's
ESM output ("Dynamic require of http is not supported"). Two further
CJS/esbuild traps were found and fixed in `server/app.ts`:

1. esbuild replaces `import.meta` with `{}` in CJS output, so the old
   `fileURLToPath(import.meta.url)` at module top level threw at bundle
   load. The directory is now resolved lazily: in a CJS bundle Node's
   `__dirname` is used (via a direct `eval` so the bundler cannot
   statically replace it); in ESM it falls back to `import.meta.url`.
   `import.meta.url` is never evaluated at module top level anymore.
2. The `/admin` page lookup now tries several candidate locations
   (`<bundle-dir>/admin.html`, `<bundle-dir>/server/admin.html`,
   `<cwd>/server/admin.html`), so it works both locally and in the
   Netlify bundle where `server/admin.html` is shipped via
   `included_files` in `netlify.toml`.

Verified with esbuild `--format=cjs` bundles of both functions:
bundled health → 200, bundled sign-up → 201 pending, bundled login
before approval → 403, bundled `/admin` → 200 with the panel title.
(esbuild prints a benign warning "You need to set the output format to
esm for import.meta to work correctly" during bundling; the bundles
above prove it is harmless — the lazy fallback is only evaluated in ESM.)

## Local launcher (server.ts, production mode)

`NODE_ENV=production PORT=3102 npx tsx server.ts`: `/api/health` 200,
SPA root `/` 200, `/admin` 200.

## Unchanged (verified by diff against the AI Studio source copy)

- `src/engine/` identical — PLC logic untouched, **S_CU bug unchanged**.
- `src/index.css` identical — grey-black theme + `#22C55E` (RUN /
  energised / ON I/O) intact.
- `src/App.tsx`: `isRunning` still defaults to `false` — projects
  still start STOPPED. MenuDrawer Admin Panel tab (navid/matin only)
  still present.

## NOT tested (needs the parent / Navid — see DEPLOY.md)

- **Built-in navid/matin login was NOT tested.** Their passwords are
  not recorded anywhere and were not guessed. Navid tests them on the
  deployed site.
- **No live deployment exists yet.** Nothing was pushed to GitHub,
  nothing was created on Netlify or Supabase (live browser work is the
  parent agent's job). `netlify.toml` and the function entries are
  prepared but unexecuted. The declarative `netlify.toml` routing
  (redirects) must be confirmed by the `/api/health` check on first
  deploy.
- **Supabase store code is untested end-to-end** — no Supabase
  project exists yet, so the `SupabaseStore` class was type-checked
  only (`tsc` passes). It must be smoke-tested after step 3 of
  DEPLOY.md (`/api/health` should report `"store":"supabase"`).
- **`netlify dev` / Netlify CLI was not run** (no Netlify CLI login);
  the function entries were instead exercised through the harness above
  plus real esbuild CJS bundles, which is the same bundler Netlify uses.
- **No real-phone / browser test** of the Netlify SPA (login screen
  rendering, splash, RUN/STOP). The built JS was verified to contain
  no baked-in API URL (same-origin) only.
- Email verification is still not connected (no provider configured).
