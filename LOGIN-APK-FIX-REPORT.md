# Login fix + fresh APK — report (2026-12-10)

Navid tested login on the live Netlify site and navid/matin logins failed.
Root cause found and fixed (see below). No passwords are recorded in this
file or anywhere in the tree — only hashes.

## 1. Why navid's login failed on the live site

Two salt encodings exist in this codebase and give DIFFERENT scrypt hashes
from the same password:
- Server (Node): `crypto.scryptSync(password, salt, 64)` with `salt` as the
  hex STRING (UTF-8 bytes of the hex characters).
- Browser offline login (scrypt-js): the salt as the RAW BYTES of the hex string.

The navid hash in the repo was the raw-bytes-scheme hash, so the server
(string-salt scheme) could never verify it. The matin hash in the repo was
already the correct string-salt-scheme hash.

## 2. Fix applied (Task 1)

- `server/app.ts`: navid's `hashHex` recomputed with the server's
  string-salt scheme (same salt, same scrypt parameters N=16384/r=8/p=1,
  keylen 64). Matin's hash was already correct and is unchanged.
- `src/engine/offlineAuth.ts` (new): offline login for the APK with the
  raw-bytes-scheme hashes (navid's stored hash was already correct for
  that scheme; matin's was recomputed). Fixes the same class of bug in
  the APK, where the old offline hashes could never verify.
- `src/components/LoginScreen.tsx`: falls back to the offline built-in
  login when the server does not answer (APK / no server), in both the
  non-OK and the fetch-failure branches. Wrong passwords still fail.
- `vite.config.ts`: `base: './'` when `CAPACITOR_BUILD=1` (APK WebView).
- `package.json` / `package-lock.json`: added `scrypt-js` and
  `@capacitor/{core,cli,android}` (needed by the APK workflow; harmless
  for Netlify).
- `capacitor.config.json` (new): app id `com.navvidreza.simaticlad`.
- `.github/workflows/android-build.yml` (new): fixed APK workflow — uses
  `npm ci --legacy-peer-deps` and `CAPACITOR_BUILD=1 npm run build`.

## 3. Local test results (Node 24, 2026-12-10)

Server (`node server.ts`, production mode):
- navid login → 200, token (64 chars), `isVip: true` — PASS
- matin login → 200, token (64 chars), `isVip: true` — PASS
- Wrong password (both accounts) → rejected — PASS
- `/api/admin/summary` with navid session → 200 — PASS
- `/api/admin/users` with matin session → 200 — PASS
- `/admin` page → 200 — PASS
- `npx tsc --noEmit` → 0 errors; `npm run build` → OK (both normal and
  `CAPACITOR_BUILD=1` builds).

Offline login (scrypt-js, as the APK uses it):
- navid correct password verifies, wrong rejected — PASS
- matin correct password verifies, wrong rejected — PASS

## 4. APK (Task 2)

- Current source synced into `workspace/apk-build/simatic-lad-studio/`
  (src, public, index.html, vite.config.ts, package.json/lock,
  tsconfig.json, metadata.json); `npx cap sync android` OK; both offline
  hashes present in the synced bundle.
- **No APK was produced locally**: Gradle cannot run in this sandbox
  (daemon TCP loopback is intercepted — "Could not receive a message
  from the daemon", re-confirmed 2026-12-10). The APK must be built by
  GitHub Actions (see DEPLOY.md § APK).
- The old APK at `workspace/apk-build/app-debug.apk` (2026-12-09, 5.2 MB)
  is still there and is STALE — do not send it to Navid as the current
  version. Replace it with the Actions artifact when it is built.

## 5. What the parent must do

1. Upload to GitHub `navvidreza/simatic-lad-studio` (main), via the
   website route (connector push fails 403): `server/app.ts`,
   `src/engine/offlineAuth.ts`, `src/components/LoginScreen.tsx`,
   `vite.config.ts`, `package.json`, `package-lock.json`,
   `capacitor.config.json`, `.github/workflows/android-build.yml`,
   this file. Netlify auto-deploys on push — verify
   `https://simatic-lad-studio.netlify.app/api/health` afterwards.
2. After the push, the APK workflow will trigger (push with `src/**`
   changes) — or run it manually: repo → Actions → "Build Android APK
   (debug)" → Run workflow. Download artifact
   `simatic-lad-studio-debug-apk` → save as
   `workspace/apk-build/app-debug.apk`, replacing the stale one.
3. Navid re-tests login on the live site (both accounts) and installs
   the new APK on his phone.
4. Supabase step is still pending (separate task): file store is lost
   on serverless restarts.
