/// <reference types="node" />
// SIMATIC LAD Studio Mobile — auth/admin API app factory.
//
// Builds the Express app used by:
//  1. server.ts (local dev / Docker) — serves the API + the built Vite SPA.
//  2. netlify/functions/api.ts + admin.ts (Netlify serverless) — serve
//     the API and the /admin panel; Netlify serves the SPA itself from
//     dist/, same origin, so no CORS is needed there.
//  3. api/index.ts + api/admin.ts (Vercel serverless, kept as a fallback
//     — Vercel login is blocked for Navid: its SMS verification rejects
//     Iranian phone numbers. Render is blocked too: it demands a card.)
//
// The file store is LOCAL-DEV ONLY. On serverless (no disk)
// Supabase Postgres (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) is the
// required durable store — see server/store.ts and supabase/schema.sql.
//
// Auth model:
//  - Built-in operators navid / matin: scrypt hashes hard-coded below
//    (unchanged from the Arvan build). They are always approved VIP admins.
//  - Signed-up users: stored via the store layer (server/store.ts).
//    Default store is a JSON file (data/accounts.json); if SUPABASE_URL +
//    SUPABASE_SERVICE_ROLE_KEY are set, Supabase Postgres is used instead
//    (durable on serverless, where there is no persistent disk).
//    Sign-ups start as `pending` and CANNOT log in until Navid (or matin)
//    approves them in the admin panel (/admin). Approval can set VIP and
//    an expiry date; suspend / reject / expiry block login again.
//  - Sessions are persisted in the store (only a sha256 of the token is
//    kept), so a serverless cold start no longer forces every
//    user to log in again — the token in the browser still validates.
//
// Env vars:
//  PORT (default 3000; local only), NODE_ENV, CORS_ORIGINS
//  (comma-separated, default: GitHub Pages + varaholding.ir + Netlify + Vercel + localhost),
//  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (optional, recommended),
//  ADMIN_TOKEN (optional bootstrap admin secret for the /api/admin API;
//  when unset, only navid/matin sessions can use admin endpoints).
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  createStore,
  type BuiltinAdminOverride,
  type Store,
  type StoreData,
  type StoredPasswordResetRequest,
  type StoredProfileChangeRequest,
  type StoredUser,
} from './store.ts';

// Directory of this file, bundler-safe. Netlify Functions are bundled
// as CJS (see netlify/functions/package.json), where esbuild replaces
// `import.meta` with `{}` — so `fileURLToPath(import.meta.url)` throws
// at bundle load and must never run at module top level in a bundle.
// In a CJS bundle Node provides `__dirname` (the bundle directory); in
// ESM (tsx local dev, Vercel) fall back to import.meta.url, evaluated
// lazily inside the IIFE below so CJS never touches it.
// The check runs through a direct eval so the bundler cannot statically
// replace it, and the result is stored in `appDir` (not `__dirname`) so
// the check never shadows the CJS variable it is testing for.
// eslint-disable-next-line no-eval
const appDir: string = (() => {
  try {
    const dir: unknown = eval('typeof __dirname === "string" ? __dirname : null');
    if (typeof dir === 'string' && dir) return dir;
  } catch {
    // Not CJS — fall through to the ESM path below.
  }
  return path.dirname(fileURLToPath(import.meta.url));
})();

type BuiltinKey = 'navid' | 'matin';

interface AccountRecord {
  builtinKey: BuiltinKey;
  username: string;
  salt: string;
  hashHex: string;
  isVip: boolean;
}

interface SessionRecord {
  username: string;
  accountKey: string;
  isVip: boolean;
  createdAt: number;
  expiresAt: number;
}

// Salted scrypt password hashes (keylen = 64 bytes). No plaintext passwords are stored in code.
const DEFAULT_ACCOUNTS: AccountRecord[] = [
  {
    builtinKey: 'navid',
    username: 'navid',
    salt: 'c0fdb07d898f3d2e7e7ceed6cadf1c08',
    hashHex:
      'c6a13e30940f31a849ea34e3f63234a0d194dfa2cccae2e64451df2e18e8169b732271fe0dcdc27424909f922f96c8f9aaebade919a00edb1eb53f9305641bd7',
    isVip: true,
  },
  {
    builtinKey: 'matin',
    username: 'matin',
    salt: '7281670b9e8b079af699b11c1f9d6bf7',
    hashHex:
      'dc9144ff3bc18cc1a2896c87fa64439f3b7716005d4ff15072e7f2b76a750cebf216a5cd5fa93db35192e102529bf70daec99c4d29fda58ef39dc6c1b6eb79f8',
    isVip: true,
  },
];

const ADMIN_USERNAMES = new Set(['navid', 'matin']);

// Dummy account record used when username is not found so scrypt timing stays consistent.
const DUMMY_SALT = '0123456789abcdef0123456789abcdef';
const DUMMY_HASH = Buffer.alloc(64, 0);

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_SESSIONS = 500;
const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;

const RESET_EXPIRY_MS = 72 * 60 * 60 * 1000;
const RESET_RATE_WINDOW_MS = 60 * 60 * 1000;
const RESET_MAX_PER_IDENTIFIER_PER_HOUR = 5;
const RESET_MAX_PER_IP_PER_HOUR = 20;
const RESET_GENERIC_MESSAGE = 'If the account exists, your request was sent to the admin';

// Simple per-IP failed login rate limiter (25 failed attempts per 60 seconds)
const RATE_WINDOW_MS = 60 * 1000;
const MAX_FAILED_ATTEMPTS = 25;
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: Request): string {
  // Netlify sets x-nf-client-connection-ip to the real client IP at the
  // edge — it cannot be spoofed by the client. Never trust
  // x-forwarded-for: its first entry is whatever the client sends.
  const nfIp = req.headers['x-nf-client-connection-ip'];
  if (typeof nfIp === 'string' && nfIp.length > 0) return nfIp.trim();
  return req.socket.remoteAddress || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry) return false;
  if (now >= entry.resetAt) {
    failedAttempts.delete(ip);
    return false;
  }
  return entry.count >= MAX_FAILED_ATTEMPTS;
}

function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || now >= entry.resetAt) {
    failedAttempts.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearFailedAttempts(ip: string): void {
  failedAttempts.delete(ip);
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    return token.length > 0 ? token : null;
  }
  return null;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function scryptHash(password: string, salt: string): Buffer {
  return crypto.scryptSync(password, salt, 64);
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(6).toString('hex')}`;
}

function publicUser(u: StoredUser) {
  return {
    id: u.id,
    fullName: u.fullName,
    gmail: u.gmail,
    username: u.username,
    isVip: u.isVip,
    vipRequested: u.vipRequested,
    vipRequestedAt: u.vipRequestedAt ?? null,
    status: u.status,
    expiresAt: u.expiresAt,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

function publicProfileChangeRequest(r: StoredProfileChangeRequest | null | undefined) {
  if (!r) return null;
  return {
    id: r.id,
    requestedUsername: r.requestedUsername,
    requestedGmail: r.requestedGmail,
    currentUsername: r.currentUsername,
    currentGmail: r.currentGmail,
    status: r.status,
    rejectionReason: r.rejectionReason ?? null,
    createdAt: r.createdAt,
    decidedAt: r.decidedAt ?? null,
  };
}

function getSessionBuiltinKey(session: SessionRecord): BuiltinKey | null {
  const keyLower = session.accountKey.trim().toLowerCase();
  if (keyLower === 'navid' || keyLower === 'matin') return keyLower;
  const userLower = session.username.trim().toLowerCase();
  if (userLower === 'navid' || userLower === 'matin') return userLower;
  return null;
}

function resolveBuiltinAccount(
  builtinKey: BuiltinKey,
  overrides: BuiltinAdminOverride[]
) {
  const base = DEFAULT_ACCOUNTS.find((a) => a.builtinKey === builtinKey)!;
  const ov = overrides.find((o) => o.builtinKey === builtinKey);
  return {
    builtinKey,
    username: ov?.username?.trim() ? ov.username.trim().toLowerCase() : base.username,
    gmail: ov?.gmail ? ov.gmail.trim().toLowerCase() : null,
    salt: ov?.salt || base.salt,
    hashHex: ov?.hashHex || base.hashHex,
    isVip: true,
  };
}

function findLatestChangeRequest(
  data: StoreData,
  requesterType: 'user' | 'builtin_admin',
  requesterId: string
): StoredProfileChangeRequest | null {
  const matching = data.profileChangeRequests
    .filter((r) => r.requesterType === requesterType && r.requesterId === requesterId)
    .sort((a, b) => b.createdAt - a.createdAt);
  return matching[0] ?? null;
}

function expirePendingPasswordResets(data: StoreData, now: number): boolean {
  let changed = false;
  for (const r of data.passwordResetRequests) {
    if (r.status === 'pending' && r.expiresAt <= now) {
      r.status = 'rejected';
      r.updatedAt = now;
      r.resolvedAt = now;
      changed = true;
    }
  }
  return changed;
}

function adminPasswordResetView(
  r: StoredPasswordResetRequest,
  data: StoreData
) {
  let matchedType: 'user' | 'builtin_admin' | 'unmatched' = 'unmatched';
  let matchedUsername: string | null = null;
  let matchedGmail: string | null = null;
  let matchedFullName: string | null = null;
  let matchedBuiltinKey: BuiltinKey | null = null;
  let matchedUserStatus: string | null = null;

  if (r.matchedBuiltinKey) {
    const resolved = resolveBuiltinAccount(
      r.matchedBuiltinKey,
      data.builtinAdminOverrides
    );
    matchedType = 'builtin_admin';
    matchedBuiltinKey = r.matchedBuiltinKey;
    matchedUsername = resolved.username;
    matchedGmail = resolved.gmail;
    matchedFullName = `Admin (${r.matchedBuiltinKey})`;
    matchedUserStatus = 'admin';
  } else if (r.matchedUserId) {
    const u = data.users.find((x) => x.id === r.matchedUserId);
    if (u) {
      matchedType = 'user';
      matchedUsername = u.username;
      matchedGmail = u.gmail;
      matchedFullName = u.fullName;
      matchedUserStatus = u.status;
    }
  }

  return {
    id: r.id,
    identifier: r.identifier,
    status: r.status,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    expiresAt: r.expiresAt,
    resolvedAt: r.resolvedAt ?? null,
    matchedType,
    matchedBuiltinKey,
    matchedUsername,
    matchedGmail,
    matchedFullName,
    matchedUserStatus,
  };
}

function pruneSessions(data: StoreData): void {
  const now = Date.now();
  data.sessions = data.sessions.filter((s) => s.expiresAt > now);
  while (data.sessions.length >= MAX_SESSIONS) data.sessions.shift();
}

export async function createApp(): Promise<{ app: Express; storeKind: string }> {
  const store: Store = createStore();
  console.log(`Auth store: ${store.kind}`);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  // The store is read-modify-write (load the whole dataset, change it,
  // save it back). Two requests running at the same time in one function
  // instance could overwrite each other's changes, so /api/* requests
  // run one at a time here. Best-effort only: separate serverless
  // instances still run in parallel, so the database unique constraints
  // (gmail, username) remain the last line of defence.
  let apiQueue: Promise<void> = Promise.resolve();
  app.use('/api', (_req, res, next) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = apiQueue;
    apiQueue = prev.then(() => gate);
    void prev.then(() => {
      let done = false;
      const finish = () => {
        if (!done) {
          done = true;
          release();
        }
      };
      res.on('finish', finish);
      res.on('close', finish);
      next();
    });
  });

  // CORS: the static SPA lives on another origin (GitHub Pages / custom
  // domain / AI Studio preview), so the API must allow it. Default allow-list
  // covers the planned hosts + AI Studio preview origins; override with
  // CORS_ORIGINS (comma-separated, or "*").
  // Capacitor APK origins must be included: the APK's WebView sends
  // Origin capacitor://localhost (Android) — without it the WebView
  // blocks every API response and sign-up falls back to local-only.
  const corsOrigins = (process.env.CORS_ORIGINS ??
    'https://navvidreza.github.io,https://varaholding.ir,https://www.varaholding.ir,https://simatic-lad-studio.netlify.app,https://simatic-lad-studio.vercel.app,http://localhost:3000,http://localhost:5173,capacitor://localhost,http://localhost,https://localhost')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const appOrigin = (() => {
    const raw = process.env.APP_URL?.trim();
    if (!raw) return null;
    try {
      return new URL(raw).origin;
    } catch {
      return null;
    }
  })();
  if (appOrigin && !corsOrigins.includes(appOrigin)) {
    corsOrigins.push(appOrigin);
  }
  const corsAll = corsOrigins.includes('*');
  const isAllowedOrigin = (origin: string): boolean => {
    if (corsAll || corsOrigins.includes(origin)) return true;
    try {
      const parsed = new URL(origin);
      return (
        parsed.protocol === 'https:' &&
        /^ais-(dev|pre)-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i.test(parsed.hostname)
      );
    } catch {
      return false;
    }
  };
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Admin-Token, apikey, x-client-info'
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use('/api/auth', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Server-side proxy when running via server.ts without local Supabase keys:
  // keeps AI Studio preview requests same-origin (no browser CORS block) while
  // persisting registrations/logins in the live shared Supabase database.
  const isServerlessRuntime = Boolean(
    process.env.NETLIFY || process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  const upstreamBase = (
    process.env.UPSTREAM_API_URL ??
    'https://koonfalejvsrtgiwylqr.supabase.co/functions/v1/api'
  )
    .trim()
    .replace(/\/$/, '');
  if (store.kind === 'file' && !isServerlessRuntime && upstreamBase && upstreamBase !== 'off') {
    const expectedOrigin = new URL(upstreamBase).origin;
    const expectedPrefix = new URL(upstreamBase).pathname.replace(/\/$/, '');
    app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
      try {
        const cleanSuffix = req.url.startsWith('/') ? req.url : `/${req.url}`;
        const target = new URL(`${upstreamBase}/api${cleanSuffix}`);
        if (target.origin !== expectedOrigin || !target.pathname.startsWith(`${expectedPrefix}/api`)) {
          res.status(400).json({ error: 'Invalid API path' });
          return;
        }
        const forwardHeaders: Record<string, string> = {};
        if (typeof req.headers.authorization === 'string') {
          forwardHeaders.authorization = req.headers.authorization;
        }
        if (typeof req.headers['x-admin-token'] === 'string') {
          forwardHeaders['x-admin-token'] = req.headers['x-admin-token'];
        }
        const hasBody = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
        if (hasBody) {
          forwardHeaders['content-type'] = 'application/json';
        }
        const upstreamRes = await fetch(target.toString(), {
          method: req.method,
          headers: forwardHeaders,
          body: hasBody ? JSON.stringify(req.body ?? {}) : undefined,
          signal: AbortSignal.timeout(12_000),
        });
        const contentType = upstreamRes.headers.get('content-type') || 'application/json';
        const text = await upstreamRes.text();
        if (upstreamRes.status === 404) {
          let isRouteMissing = false;
          try {
            const parsed = JSON.parse(text) as { error?: unknown } | null;
            isRouteMissing = parsed?.error === 'Not found';
          } catch {
            // Non-JSON 404 from upstream gateway
          }
          if (isRouteMissing) {
            next();
            return;
          }
        }
        res.status(upstreamRes.status).type(contentType).send(text);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upstream API unreachable';
        res.status(502).json({ error: `Upstream API error: ${msg}` });
      }
    });
  }

  async function findSession(token: string): Promise<SessionRecord | null> {
    const data = await store.load();
    const rec = data.sessions.find((s) => s.tokenHash === hashToken(token));
    if (!rec || Date.now() >= rec.expiresAt) return null;
    return {
      username: rec.username,
      accountKey: rec.accountKey,
      isVip: rec.isVip,
      createdAt: rec.createdAt,
      expiresAt: rec.expiresAt,
    };
  }

  async function createSession(username: string, accountKey: string, isVip: boolean) {
    const data = await store.load();
    pruneSessions(data);
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    data.sessions.push({
      tokenHash: hashToken(token),
      username,
      accountKey,
      isVip,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });
    await store.save(data);
    return token;
  }

  async function destroySession(token: string) {
    const data = await store.load();
    const before = data.sessions.length;
    data.sessions = data.sessions.filter((s) => s.tokenHash !== hashToken(token));
    if (data.sessions.length !== before) await store.save(data);
  }

  function verifyBuiltIn(
    identifier: string,
    password: string,
    overrides: BuiltinAdminOverride[]
  ): ReturnType<typeof resolveBuiltinAccount> | null {
    const normalized = identifier.trim().toLowerCase();
    const resolvedList = DEFAULT_ACCOUNTS.map((a) =>
      resolveBuiltinAccount(a.builtinKey, overrides)
    );
    const account =
      resolvedList.find(
        (a) =>
          a.username.toLowerCase() === normalized ||
          (a.gmail && a.gmail.toLowerCase() === normalized)
      ) ?? null;
    const salt = account ? account.salt : DUMMY_SALT;
    const expected = account ? Buffer.from(account.hashHex, 'hex') : DUMMY_HASH;
    const derived = scryptHash(password, salt);
    const ok = derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    return account && ok ? account : null;
  }

  // Admin auth: a built-in admin session (navid/matin, even after username rename),
  // or the ADMIN_TOKEN bootstrap secret compared in constant time.
  async function getAdminIdentity(req: Request): Promise<string | null> {
    const adminToken = process.env.ADMIN_TOKEN ?? '';
    const supplied = req.headers['x-admin-token'];
    if (adminToken && typeof supplied === 'string') {
      const a = crypto.createHash('sha256').update(supplied).digest();
      const b = crypto.createHash('sha256').update(adminToken).digest();
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) return 'admin_token';
    }
    const token = extractBearerToken(req);
    if (token) {
      const session = await findSession(token);
      if (session) {
        const builtinKey = getSessionBuiltinKey(session);
        if (builtinKey) return session.username || builtinKey;
      }
    }
    return null;
  }

  async function requireAdmin(req: Request, res: Response): Promise<boolean> {
    const identity = await getAdminIdentity(req);
    if (identity) return true;
    res.status(403).json({ error: 'Admin access required' });
    return false;
  }

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true, store: store.kind, time: new Date().toISOString() });
  });

  // Username rules (sign-up + admin create + change request): 3-20 chars,
  // lowercase letters, digits or underscore. Uniqueness checks cover regular
  // users, reserved built-in admin names, and active built-in admin overrides.
  const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;
  function isUsernameTaken(
    data: StoreData,
    candidateUsername: string,
    opts?: { excludeUserId?: string; excludeBuiltinKey?: BuiltinKey }
  ): boolean {
    const u = candidateUsername.toLowerCase();
    if (ADMIN_USERNAMES.has(u) && opts?.excludeBuiltinKey !== u) return true;
    if (
      data.users.some(
        (x) => x.id !== opts?.excludeUserId && x.username.toLowerCase() === u
      )
    ) {
      return true;
    }
    for (const acc of DEFAULT_ACCOUNTS) {
      if (acc.builtinKey === opts?.excludeBuiltinKey) continue;
      const resolved = resolveBuiltinAccount(acc.builtinKey, data.builtinAdminOverrides);
      if (resolved.username.toLowerCase() === u) return true;
    }
    return false;
  }

  function isGmailTaken(
    data: StoreData,
    candidateGmail: string,
    opts?: { excludeUserId?: string; excludeBuiltinKey?: BuiltinKey }
  ): boolean {
    const g = candidateGmail.toLowerCase();
    if (ADMIN_USERNAMES.has(g)) return true;
    if (
      data.users.some(
        (x) => x.id !== opts?.excludeUserId && x.gmail.toLowerCase() === g
      )
    ) {
      return true;
    }
    for (const ov of data.builtinAdminOverrides) {
      if (ov.builtinKey === opts?.excludeBuiltinKey) continue;
      if (ov.gmail && ov.gmail.toLowerCase() === g) return true;
    }
    return false;
  }

  // ---------------------------------------------------------- sign-up (pending)
  app.post('/api/auth/signup', async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
    const gmail = typeof body?.gmail === 'string' ? body.gmail.trim().toLowerCase() : '';
    const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const vipRequested = body?.isVip === true;

    if (!fullName || fullName.length > 100) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!USERNAME_REGEX.test(username)) {
      res.status(400).json({ error: 'Please choose a username: 3-20 characters, letters, numbers or underscore.' });
      return;
    }
    if (!GMAIL_REGEX.test(gmail)) {
      res.status(400).json({ error: 'Please enter a valid @gmail.com address.' });
      return;
    }
    if (!password || password.length < 6 || password.length > 200) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (ADMIN_USERNAMES.has(gmail)) {
      res.status(409).json({ error: 'This account already exists.' });
      return;
    }

    const data = await store.load();
    if (isUsernameTaken(data, username)) {
      res.status(409).json({ error: 'This username is already taken. Please choose another one.', errorCode: 'username_taken' });
      return;
    }
    const existing = data.users.find((u) => u.gmail === gmail);
    if (existing) {
      if (existing.status === 'pending') {
        res.status(200).json({ ok: true, status: 'pending', message: 'Registration already received; waiting for approval.' });
        return;
      }
      res.status(409).json({ error: 'This Gmail is already registered.' });
      return;
    }
    if (isGmailTaken(data, gmail)) {
      res.status(409).json({ error: 'This Gmail is already registered.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hashHex = scryptHash(password, salt).toString('hex');
    const now = Date.now();
    const user: StoredUser = {
      id: newId('usr'),
      fullName,
      gmail,
      username,
      salt,
      hashHex,
      isVip: false,
      vipRequested,
      vipRequestedAt: vipRequested ? now : null,
      status: 'pending',
      expiresAt: null,
      createdAt: now,
      updatedAt: now,
    };
    data.users.push(user);
    await store.save(data);
    res.status(201).json({ ok: true, status: 'pending', message: 'Registration received. Navid must approve it before you can sign in.' });
  });

  // ---------------------------------------------------------- login (approved only)
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a minute and try again.' });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const username = typeof body?.username === 'string' ? body.username : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username.trim() || !password || username.length > 100 || password.length > 200) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Wrong username or password' });
      return;
    }

    // Built-in operators (checking builtin_admin_overrides first): always approved, VIP, admins.
    const data = await store.load();
    const builtIn = verifyBuiltIn(username, password, data.builtinAdminOverrides);
    if (builtIn) {
      clearFailedAttempts(ip);
      const token = await createSession(builtIn.username, builtIn.builtinKey, true);
      const latestReq = findLatestChangeRequest(data, 'builtin_admin', builtIn.builtinKey);
      res.status(200).json({
        token,
        username: builtIn.username,
        fullName: builtIn.username,
        gmail: builtIn.gmail,
        isVip: true,
        vipRequested: false,
        vipRequestedAt: null,
        status: 'admin',
        expiresAt: null,
        isBuiltinAdmin: true,
        profileChangeRequest: publicProfileChangeRequest(latestReq),
      });
      return;
    }

    // Stored (signed-up) users: must be approved, not suspended/rejected/expired.
    const identifier = username.trim().toLowerCase();
    const user = data.users.find((u) => u.gmail === identifier || u.username === identifier);
    if (user) {
      const derived = scryptHash(password, user.salt);
      const expected = Buffer.from(user.hashHex, 'hex');
      if (derived.length === expected.length && crypto.timingSafeEqual(derived, expected)) {
        if (user.status === 'pending') {
          res.status(403).json({ error: 'Your registration is waiting for approval.', errorCode: 'pending_approval' });
          return;
        }
        if (user.status === 'suspended') {
          res.status(403).json({ error: 'This account is suspended.', errorCode: 'suspended' });
          return;
        }
        if (user.status === 'rejected') {
          res.status(403).json({ error: 'This registration was rejected.', errorCode: 'rejected' });
          return;
        }
        if (user.expiresAt != null && Date.now() >= user.expiresAt) {
          res.status(403).json({ error: 'This account has expired.', errorCode: 'expired' });
          return;
        }
        clearFailedAttempts(ip);
        const token = await createSession(user.username, user.gmail, user.isVip);
        const latestReq = findLatestChangeRequest(data, 'user', user.id);
        res.status(200).json({
          token,
          username: user.username,
          fullName: user.fullName || user.gmail,
          gmail: user.gmail,
          isVip: user.isVip,
          vipRequested: user.vipRequested,
          vipRequestedAt: user.vipRequestedAt ?? null,
          status: user.status,
          expiresAt: user.expiresAt,
          isBuiltinAdmin: false,
          profileChangeRequest: publicProfileChangeRequest(latestReq),
        });
        return;
      }
    }

    recordFailedAttempt(ip);
    res.status(401).json({ error: 'Wrong username or password' });
  });

  app.get('/api/auth/me', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const session = await findSession(token);
    if (!session) {
      res.status(401).json({ error: 'Session expired' });
      return;
    }

    const data = await store.load();
    const builtinKey = getSessionBuiltinKey(session);
    if (builtinKey) {
      const resolved = resolveBuiltinAccount(builtinKey, data.builtinAdminOverrides);
      const latestReq = findLatestChangeRequest(data, 'builtin_admin', builtinKey);
      res.status(200).json({
        username: resolved.username,
        fullName: resolved.username,
        gmail: resolved.gmail,
        isVip: true,
        vipRequested: false,
        vipRequestedAt: null,
        status: 'admin',
        expiresAt: null,
        isBuiltinAdmin: true,
        profileChangeRequest: publicProfileChangeRequest(latestReq),
      });
      return;
    }

    const user = data.users.find(
      (u) => u.gmail === session.accountKey || u.username === session.username
    );
    if (
      !user ||
      user.status !== 'approved' ||
      (user.expiresAt != null && Date.now() >= user.expiresAt)
    ) {
      await destroySession(token);
      res.status(401).json({ error: 'Session expired' });
      return;
    }
    const latestReq = findLatestChangeRequest(data, 'user', user.id);
    res.status(200).json({
      username: user.username,
      fullName: user.fullName,
      gmail: user.gmail,
      isVip: user.isVip,
      vipRequested: user.vipRequested,
      vipRequestedAt: user.vipRequestedAt ?? null,
      status: user.status,
      expiresAt: user.expiresAt,
      isBuiltinAdmin: false,
      profileChangeRequest: publicProfileChangeRequest(latestReq),
    });
  });

  app.post('/api/auth/profile-change-request', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const session = await findSession(token);
    if (!session) {
      res.status(401).json({ error: 'Session expired' });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const rawUsername = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
    const rawGmail = typeof body?.gmail === 'string' ? body.gmail.trim().toLowerCase() : '';

    if (rawUsername && !USERNAME_REGEX.test(rawUsername)) {
      res.status(400).json({
        error: 'Username must be 3-20 characters: lowercase letters, numbers, or underscore.',
      });
      return;
    }
    if (rawGmail && !GMAIL_REGEX.test(rawGmail)) {
      res.status(400).json({ error: 'Please enter a valid @gmail.com address.' });
      return;
    }

    const data = await store.load();
    const builtinKey = getSessionBuiltinKey(session);

    let requesterType: 'user' | 'builtin_admin';
    let requesterId: string;
    let currentUsername: string;
    let currentGmail: string | null;
    let excludeUserId: string | undefined;
    let excludeBuiltinKey: BuiltinKey | undefined;

    if (builtinKey) {
      const resolved = resolveBuiltinAccount(builtinKey, data.builtinAdminOverrides);
      requesterType = 'builtin_admin';
      requesterId = builtinKey;
      currentUsername = resolved.username;
      currentGmail = resolved.gmail;
      excludeBuiltinKey = builtinKey;
    } else {
      const user = data.users.find(
        (u) => u.gmail === session.accountKey || u.username === session.username
      );
      if (
        !user ||
        user.status !== 'approved' ||
        (user.expiresAt != null && Date.now() >= user.expiresAt)
      ) {
        await destroySession(token);
        res.status(401).json({ error: 'Session expired' });
        return;
      }
      requesterType = 'user';
      requesterId = user.id;
      currentUsername = user.username;
      currentGmail = user.gmail;
      excludeUserId = user.id;
    }

    const requestedUsername =
      rawUsername && rawUsername !== currentUsername.toLowerCase() ? rawUsername : null;
    const requestedGmail =
      rawGmail && rawGmail !== (currentGmail ?? '').toLowerCase() ? rawGmail : null;

    if (!requestedUsername && !requestedGmail) {
      res.status(400).json({
        error: 'Please enter a new username or Gmail different from your current one.',
      });
      return;
    }

    const alreadyPending = data.profileChangeRequests.find(
      (r) =>
        r.requesterType === requesterType &&
        r.requesterId === requesterId &&
        r.status === 'pending'
    );
    if (alreadyPending) {
      res.status(409).json({
        error: 'You already have a pending change request. Withdraw it before submitting another.',
        errorCode: 'request_already_pending',
      });
      return;
    }

    if (
      requestedUsername &&
      isUsernameTaken(data, requestedUsername, { excludeUserId, excludeBuiltinKey })
    ) {
      res.status(409).json({
        error: 'This username is already taken. Please choose another one.',
        errorCode: 'username_taken',
      });
      return;
    }
    if (
      requestedGmail &&
      isGmailTaken(data, requestedGmail, { excludeUserId, excludeBuiltinKey })
    ) {
      res.status(409).json({
        error: 'This Gmail is already registered.',
        errorCode: 'gmail_taken',
      });
      return;
    }

    const requestRecord: StoredProfileChangeRequest = {
      id: newId('pcr'),
      requesterType,
      requesterId,
      currentUsername,
      currentGmail,
      requestedUsername,
      requestedGmail,
      status: 'pending',
      rejectionReason: null,
      createdAt: Date.now(),
      decidedAt: null,
      decidedBy: null,
    };
    data.profileChangeRequests.unshift(requestRecord);
    await store.save(data);
    res.status(201).json({
      ok: true,
      message: 'Change request submitted. Waiting for admin approval.',
      profileChangeRequest: publicProfileChangeRequest(requestRecord),
    });
  });

  async function handleWithdrawProfileRequest(req: Request, res: Response) {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const session = await findSession(token);
    if (!session) {
      res.status(401).json({ error: 'Session expired' });
      return;
    }

    const data = await store.load();
    const builtinKey = getSessionBuiltinKey(session);
    let requesterType: 'user' | 'builtin_admin';
    let requesterId: string;

    if (builtinKey) {
      requesterType = 'builtin_admin';
      requesterId = builtinKey;
    } else {
      const user = data.users.find(
        (u) => u.gmail === session.accountKey || u.username === session.username
      );
      if (
        !user ||
        user.status !== 'approved' ||
        (user.expiresAt != null && Date.now() >= user.expiresAt)
      ) {
        await destroySession(token);
        res.status(401).json({ error: 'Session expired' });
        return;
      }
      requesterType = 'user';
      requesterId = user.id;
    }

    const pending = data.profileChangeRequests.find(
      (r) =>
        r.requesterType === requesterType &&
        r.requesterId === requesterId &&
        r.status === 'pending'
    );
    if (!pending) {
      res.status(404).json({ error: 'No pending change request found.' });
      return;
    }

    pending.status = 'withdrawn';
    pending.decidedAt = Date.now();
    await store.save(data);
    res.status(200).json({
      ok: true,
      message: 'Pending change request withdrawn.',
      profileChangeRequest: publicProfileChangeRequest(pending),
    });
  }

  app.post('/api/auth/profile-change-request/withdraw', (req, res) =>
    void handleWithdrawProfileRequest(req, res)
  );
  app.delete('/api/auth/profile-change-request', (req, res) =>
    void handleWithdrawProfileRequest(req, res)
  );

  app.post('/api/auth/change-password', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const session = await findSession(token);
    if (!session) {
      res.status(401).json({ error: 'Session expired' });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
    if (!currentPassword || currentPassword.length > 200) {
      res.status(400).json({ error: 'Please enter your current password.' });
      return;
    }
    if (!newPassword || newPassword.length < 6 || newPassword.length > 200) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const data = await store.load();
    const builtinKey = getSessionBuiltinKey(session);
    if (builtinKey) {
      const resolved = resolveBuiltinAccount(builtinKey, data.builtinAdminOverrides);
      const currentDerived = scryptHash(currentPassword, resolved.salt);
      const currentExpected = Buffer.from(resolved.hashHex, 'hex');
      if (
        currentDerived.length !== currentExpected.length ||
        !crypto.timingSafeEqual(currentDerived, currentExpected)
      ) {
        res.status(401).json({
          error: 'Current password is incorrect.',
          errorCode: 'wrong_password',
        });
        return;
      }

      const newSalt = crypto.randomBytes(16).toString('hex');
      const newHashHex = scryptHash(newPassword, newSalt).toString('hex');
      const now = Date.now();
      let existingOverride = data.builtinAdminOverrides.find(
        (o) => o.builtinKey === builtinKey
      );
      if (existingOverride) {
        existingOverride.salt = newSalt;
        existingOverride.hashHex = newHashHex;
        existingOverride.updatedAt = now;
      } else {
        existingOverride = {
          builtinKey,
          username: resolved.username,
          gmail: resolved.gmail,
          salt: newSalt,
          hashHex: newHashHex,
          updatedAt: now,
        };
        data.builtinAdminOverrides.push(existingOverride);
      }
      await store.save(data);
      res.status(200).json({ ok: true, message: 'Password updated successfully.' });
      return;
    }

    const user = data.users.find(
      (u) => u.gmail === session.accountKey || u.username === session.username
    );
    if (
      !user ||
      user.status !== 'approved' ||
      (user.expiresAt != null && Date.now() >= user.expiresAt)
    ) {
      await destroySession(token);
      res.status(401).json({ error: 'Session expired' });
      return;
    }

    const currentDerived = scryptHash(currentPassword, user.salt);
    const currentExpected = Buffer.from(user.hashHex, 'hex');
    if (
      currentDerived.length !== currentExpected.length ||
      !crypto.timingSafeEqual(currentDerived, currentExpected)
    ) {
      res.status(401).json({
        error: 'Current password is incorrect.',
        errorCode: 'wrong_password',
      });
      return;
    }

    const newSalt = crypto.randomBytes(16).toString('hex');
    user.salt = newSalt;
    user.hashHex = scryptHash(newPassword, newSalt).toString('hex');
    user.updatedAt = Date.now();
    await store.save(data);
    res.status(200).json({ ok: true, message: 'Password updated successfully.' });
  });

  // ------------------------------------------------ password reset request (public)
  app.post('/api/auth/password-reset-request', async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const rawIdentifier = typeof body?.identifier === 'string' ? body.identifier : '';
    const identifier = rawIdentifier.trim().toLowerCase();

    if (!identifier || identifier.length > 200) {
      res.status(400).json({ error: 'Please enter your username or Gmail.' });
      return;
    }

    const now = Date.now();
    const data = await store.load();
    const expiredChanged = expirePendingPasswordResets(data, now);

    // Match against built-in admins' current username/Gmail (including overrides) first,
    // then regular users' username/Gmail. Matched identity fields are kept internal only.
    let matchedBuiltinKey: BuiltinKey | null = null;
    let matchedUserId: string | null = null;

    for (const acc of DEFAULT_ACCOUNTS) {
      const resolved = resolveBuiltinAccount(acc.builtinKey, data.builtinAdminOverrides);
      if (
        resolved.username.toLowerCase() === identifier ||
        (resolved.gmail && resolved.gmail.toLowerCase() === identifier)
      ) {
        matchedBuiltinKey = resolved.builtinKey;
        break;
      }
    }

    if (!matchedBuiltinKey) {
      const matchedUser = data.users.find(
        (u) =>
          u.username.toLowerCase() === identifier ||
          u.gmail.toLowerCase() === identifier
      );
      if (matchedUser) {
        matchedUserId = matchedUser.id;
      }
    }

    const hasPending = data.passwordResetRequests.some((r) => {
      if (r.status !== 'pending' || r.expiresAt <= now) return false;
      if (matchedBuiltinKey) return r.matchedBuiltinKey === matchedBuiltinKey;
      if (matchedUserId) return r.matchedUserId === matchedUserId;
      return !r.matchedUserId && !r.matchedBuiltinKey && r.identifier === identifier;
    });

    if (hasPending) {
      if (expiredChanged) await store.save(data);
      res.status(200).json({ ok: true, message: RESET_GENERIC_MESSAGE });
      return;
    }

    const ipHash = hashToken(getClientIp(req));
    const windowStart = now - RESET_RATE_WINDOW_MS;
    const recentByIdentifier = data.passwordResetRequests.filter(
      (r) =>
        r.createdAt >= windowStart &&
        (r.identifier === identifier ||
          (matchedUserId !== null && r.matchedUserId === matchedUserId) ||
          (matchedBuiltinKey !== null && r.matchedBuiltinKey === matchedBuiltinKey))
    ).length;
    const recentByIp = data.passwordResetRequests.filter(
      (r) => r.createdAt >= windowStart && r.ipHash === ipHash
    ).length;

    if (
      recentByIdentifier >= RESET_MAX_PER_IDENTIFIER_PER_HOUR ||
      recentByIp >= RESET_MAX_PER_IP_PER_HOUR
    ) {
      if (expiredChanged) await store.save(data);
      res.status(200).json({ ok: true, message: RESET_GENERIC_MESSAGE });
      return;
    }

    const resetReq: StoredPasswordResetRequest = {
      id: newId('pwr'),
      identifier,
      matchedUserId,
      matchedBuiltinKey,
      ipHash,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      expiresAt: now + RESET_EXPIRY_MS,
      resolvedAt: null,
    };
    data.passwordResetRequests.unshift(resetReq);
    await store.save(data);
    res.status(200).json({ ok: true, message: RESET_GENERIC_MESSAGE });
  });

  app.post('/api/auth/request-vip', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const session = await findSession(token);
    if (!session) {
      res.status(401).json({ error: 'Session expired' });
      return;
    }
    if (getSessionBuiltinKey(session)) {
      res.status(200).json({
        ok: true,
        isVip: true,
        vipRequested: false,
        vipRequestedAt: null,
        message: 'VIP is already active on this admin account.',
      });
      return;
    }

    const data = await store.load();
    const user = data.users.find(
      (u) => u.gmail === session.accountKey || u.username === session.username
    );
    if (
      !user ||
      user.status !== 'approved' ||
      (user.expiresAt != null && Date.now() >= user.expiresAt)
    ) {
      await destroySession(token);
      res.status(401).json({ error: 'Session expired' });
      return;
    }

    if (user.isVip) {
      res.status(200).json({
        ok: true,
        isVip: true,
        vipRequested: false,
        vipRequestedAt: null,
        message: 'VIP is already active on this account.',
      });
      return;
    }

    const now = Date.now();
    if (!user.vipRequested) {
      user.vipRequested = true;
      user.vipRequestedAt = now;
      user.updatedAt = now;
      await store.save(data);
    }
    res.status(200).json({
      ok: true,
      isVip: false,
      vipRequested: true,
      vipRequestedAt: user.vipRequestedAt ?? now,
      message: 'Request sent, waiting for admin.',
    });
  });

  app.post('/api/auth/logout', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) await destroySession(token);
    res.status(200).json({ ok: true });
  });

  // ---------------------------------------------------------- admin API
  app.get('/api/admin/summary', async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const data = await store.load();
    const count = (s: string) => data.users.filter((u) => u.status === s).length;
    res.status(200).json({
      total: data.users.length,
      pending: count('pending'),
      approved: count('approved'),
      suspended: count('suspended'),
      rejected: count('rejected'),
      vip: data.users.filter((u) => u.isVip && u.status === 'approved').length,
      builtInAdmins: ['navid', 'matin'],
      store: store.kind,
    });
  });

  app.get('/api/admin/users', async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const data = await store.load();
    const users = [...data.users].sort((a, b) => b.createdAt - a.createdAt);
    res.status(200).json({ users: users.map(publicUser) });
  });

  async function setStatus(req: Request, res: Response, status: StoredUser['status']) {
    if (!(await requireAdmin(req, res))) return;
    const data = await store.load();
    const user = data.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    user.status = status;
    user.updatedAt = Date.now();
    if (status !== 'approved') {
      data.sessions = data.sessions.filter((s) => s.accountKey !== user.gmail && s.username !== user.username);
    }
    await store.save(data);
    res.status(200).json({ user: publicUser(user) });
  }

  app.post('/api/admin/users/:id/approve', async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const body = req.body as Record<string, unknown> | undefined;
    const data = await store.load();
    const user = data.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    user.status = 'approved';
    if (body?.isVip === true) {
      user.isVip = true;
      user.vipRequested = false;
    }
    if (body?.isVip === false) user.isVip = false;
    if (typeof body?.expiresInMonths === 'number' && body.expiresInMonths > 0) {
      user.expiresAt = Date.now() + body.expiresInMonths * 30 * 24 * 60 * 60 * 1000;
    }
    if (body?.expiresAt === null) user.expiresAt = null;
    user.updatedAt = Date.now();
    await store.save(data);
    res.status(200).json({ user: publicUser(user) });
  });
  app.post('/api/admin/users/:id/reject', (req, res) => void setStatus(req, res, 'rejected'));
  app.post('/api/admin/users/:id/suspend', (req, res) => void setStatus(req, res, 'suspended'));
  app.post('/api/admin/users/:id/reactivate', (req, res) => void setStatus(req, res, 'approved'));

  app.patch('/api/admin/users/:id', async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const body = req.body as Record<string, unknown> | undefined;
    const data = await store.load();
    const user = data.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (typeof body?.fullName === 'string' && body.fullName.trim()) user.fullName = body.fullName.trim();
    if (typeof body?.isVip === 'boolean') {
      user.isVip = body.isVip;
      if (body.isVip) user.vipRequested = false;
    }
    if (body?.expiresAt === null || typeof body?.expiresAt === 'number') user.expiresAt = body.expiresAt as number | null;
    if (typeof body?.status === 'string' && ['pending', 'approved', 'suspended', 'rejected'].includes(body.status)) {
      user.status = body.status as StoredUser['status'];
      // Same as suspend/reject: a non-approved status kills live sessions.
      if (user.status !== 'approved') {
        data.sessions = data.sessions.filter((s) => s.accountKey !== user.gmail && s.username !== user.username);
      }
    }
    user.updatedAt = Date.now();
    await store.save(data);
    res.status(200).json({ user: publicUser(user) });
  });

  app.post('/api/admin/users', async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const body = req.body as Record<string, unknown> | undefined;
    const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
    const gmail = typeof body?.gmail === 'string' ? body.gmail.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    // Username: supplied, or derived from the gmail local part (sanitised
    // to the username rules). A raw gmail can never be a username: it
    // contains @ and ., which USERNAME_REGEX rejects.
    let username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
    if (!username) {
      username = gmail
        .split('@')[0]
        .replace(/[^a-z0-9_]/g, '')
        .slice(0, 20);
      if (username.length < 3) username = `user_${newId('u').slice(-6)}`.slice(0, 20);
    }
    if (!fullName || !GMAIL_REGEX.test(gmail) || !password || password.length < 6) {
      res.status(400).json({ error: 'Full name, a valid @gmail.com address and a password of 6+ characters are required.' });
      return;
    }
    if (!USERNAME_REGEX.test(username)) {
      res.status(400).json({ error: 'Username must be 3-20 characters: letters, numbers or underscore.' });
      return;
    }
    const data = await store.load();
    if (isUsernameTaken(data, username)) {
      res.status(409).json({ error: 'This username is already taken. Please choose another one.', errorCode: 'username_taken' });
      return;
    }
    if (isGmailTaken(data, gmail)) {
      res.status(409).json({ error: 'This Gmail is already registered.' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const now = Date.now();
    const user: StoredUser = {
      id: newId('usr'),
      fullName,
      gmail,
      username,
      salt,
      hashHex: scryptHash(password, salt).toString('hex'),
      isVip: body?.isVip === true,
      vipRequested: false,
      status: 'approved',
      expiresAt: typeof body?.expiresInMonths === 'number' && body.expiresInMonths > 0
        ? now + body.expiresInMonths * 30 * 24 * 60 * 60 * 1000
        : null,
      createdAt: now,
      updatedAt: now,
    };
    data.users.push(user);
    await store.save(data);
    res.status(201).json({ user: publicUser(user) });
  });

  app.post('/api/admin/users/:id/reset-password', async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const body = req.body as Record<string, unknown> | undefined;
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    const data = await store.load();
    const user = data.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    user.salt = crypto.randomBytes(16).toString('hex');
    user.hashHex = scryptHash(password, user.salt).toString('hex');
    user.updatedAt = Date.now();
    data.sessions = data.sessions.filter((s) => s.accountKey !== user.gmail);
    await store.save(data);
    res.status(200).json({ ok: true });
  });

  app.delete('/api/admin/users/:id', async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const data = await store.load();
    const idx = data.users.findIndex((u) => u.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const [removed] = data.users.splice(idx, 1);
    data.sessions = data.sessions.filter((s) => s.accountKey !== removed.gmail);
    await store.save(data);
    res.status(200).json({ ok: true });
  });

  // ----------------------------------------- admin profile change requests
  app.get('/api/admin/profile-change-requests', async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const data = await store.load();
    const sorted = [...data.profileChangeRequests].sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return (b.decidedAt ?? b.createdAt) - (a.decidedAt ?? a.createdAt);
    });
    const requests = sorted.map((r) => {
      const user =
        r.requesterType === 'user'
          ? data.users.find((u) => u.id === r.requesterId)
          : undefined;
      return {
        ...publicProfileChangeRequest(r)!,
        requesterType: r.requesterType,
        requesterId: r.requesterId,
        requesterLabel:
          r.requesterType === 'builtin_admin'
            ? `Admin (${r.requesterId})`
            : user?.fullName || r.currentUsername,
        decidedBy: r.decidedBy ?? null,
      };
    });
    res.status(200).json({ requests });
  });

  app.post('/api/admin/profile-change-requests/:id/approve', async (req, res) => {
    const adminIdentity = await getAdminIdentity(req);
    if (!adminIdentity) {
      res.status(403).json({ error: 'Admin access required' });
      return;
    }
    const data = await store.load();
    const changeReq = data.profileChangeRequests.find((r) => r.id === req.params.id);
    if (!changeReq) {
      res.status(404).json({ error: 'Profile change request not found' });
      return;
    }
    if (changeReq.status !== 'pending') {
      res.status(400).json({ error: `Request is already ${changeReq.status}.` });
      return;
    }

    const excludeUserId =
      changeReq.requesterType === 'user' ? changeReq.requesterId : undefined;
    const excludeBuiltinKey =
      changeReq.requesterType === 'builtin_admin'
        ? (changeReq.requesterId as BuiltinKey)
        : undefined;

    if (
      changeReq.requestedUsername &&
      isUsernameTaken(data, changeReq.requestedUsername, {
        excludeUserId,
        excludeBuiltinKey,
      })
    ) {
      res.status(409).json({
        error: 'Cannot approve: requested username is already taken.',
        errorCode: 'username_taken',
      });
      return;
    }
    if (
      changeReq.requestedGmail &&
      isGmailTaken(data, changeReq.requestedGmail, {
        excludeUserId,
        excludeBuiltinKey,
      })
    ) {
      res.status(409).json({
        error: 'Cannot approve: requested Gmail is already registered.',
        errorCode: 'gmail_taken',
      });
      return;
    }

    const now = Date.now();
    if (changeReq.requesterType === 'builtin_admin') {
      const bKey: BuiltinKey = changeReq.requesterId === 'matin' ? 'matin' : 'navid';
      const resolved = resolveBuiltinAccount(bKey, data.builtinAdminOverrides);
      const nextUsername = changeReq.requestedUsername ?? resolved.username;
      const nextGmail = changeReq.requestedGmail ?? resolved.gmail;
      const existingOv = data.builtinAdminOverrides.find(
        (o) => o.builtinKey === bKey
      );
      if (existingOv) {
        existingOv.username = nextUsername;
        existingOv.gmail = nextGmail;
        existingOv.updatedAt = now;
      } else {
        data.builtinAdminOverrides.push({
          builtinKey: bKey,
          username: nextUsername,
          gmail: nextGmail,
          salt: null,
          hashHex: null,
          updatedAt: now,
        });
      }
      for (const s of data.sessions) {
        if (s.accountKey === bKey || s.username === resolved.username) {
          s.accountKey = bKey;
          s.username = nextUsername;
        }
      }
    } else {
      const user = data.users.find((u) => u.id === changeReq.requesterId);
      if (!user) {
        res.status(404).json({ error: 'Requester account no longer exists.' });
        return;
      }
      const oldUsername = user.username;
      const oldGmail = user.gmail;
      if (changeReq.requestedUsername) user.username = changeReq.requestedUsername;
      if (changeReq.requestedGmail) user.gmail = changeReq.requestedGmail;
      user.updatedAt = now;
      for (const s of data.sessions) {
        if (s.accountKey === oldGmail || s.username === oldUsername) {
          s.username = user.username;
          s.accountKey = user.gmail;
        }
      }
    }

    changeReq.status = 'approved';
    changeReq.rejectionReason = null;
    changeReq.decidedAt = now;
    changeReq.decidedBy = adminIdentity;
    await store.save(data);
    res.status(200).json({
      ok: true,
      request: {
        ...publicProfileChangeRequest(changeReq)!,
        requesterType: changeReq.requesterType,
        requesterId: changeReq.requesterId,
        decidedBy: changeReq.decidedBy,
      },
    });
  });

  app.post('/api/admin/profile-change-requests/:id/reject', async (req, res) => {
    const adminIdentity = await getAdminIdentity(req);
    if (!adminIdentity) {
      res.status(403).json({ error: 'Admin access required' });
      return;
    }
    const body = req.body as Record<string, unknown> | undefined;
    const reason =
      typeof body?.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 200)
        : null;
    const data = await store.load();
    const changeReq = data.profileChangeRequests.find((r) => r.id === req.params.id);
    if (!changeReq) {
      res.status(404).json({ error: 'Profile change request not found' });
      return;
    }
    if (changeReq.status !== 'pending') {
      res.status(400).json({ error: `Request is already ${changeReq.status}.` });
      return;
    }

    changeReq.status = 'rejected';
    changeReq.rejectionReason = reason;
    changeReq.decidedAt = Date.now();
    changeReq.decidedBy = adminIdentity;
    await store.save(data);
    res.status(200).json({
      ok: true,
      request: {
        ...publicProfileChangeRequest(changeReq)!,
        requesterType: changeReq.requesterType,
        requesterId: changeReq.requesterId,
        decidedBy: changeReq.decidedBy,
      },
    });
  });

  // ----------------------------------------- admin password reset requests
  app.get('/api/admin/password-reset-requests', async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const now = Date.now();
    const data = await store.load();
    if (expirePendingPasswordResets(data, now)) {
      await store.save(data);
    }
    const sorted = [...data.passwordResetRequests].sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (a.status !== 'pending' && b.status === 'pending') return 1;
      return b.createdAt - a.createdAt;
    });
    res.status(200).json({
      requests: sorted.map((r) => adminPasswordResetView(r, data)),
    });
  });

  app.post('/api/admin/password-reset-requests/:id/approve', async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const body = req.body as Record<string, unknown> | undefined;
    const temporaryPassword =
      typeof body?.temporaryPassword === 'string' ? body.temporaryPassword : '';
    if (!temporaryPassword || temporaryPassword.length < 6 || temporaryPassword.length > 200) {
      res.status(400).json({ error: 'Temporary password must be at least 6 characters.' });
      return;
    }

    const now = Date.now();
    const data = await store.load();
    const resetReq = data.passwordResetRequests.find((r) => r.id === req.params.id);
    if (!resetReq) {
      if (expirePendingPasswordResets(data, now)) await store.save(data);
      res.status(404).json({ error: 'Password reset request not found' });
      return;
    }

    const wasExpired = resetReq.status === 'pending' && resetReq.expiresAt <= now;
    const expiredChanged = expirePendingPasswordResets(data, now);
    if (wasExpired) {
      if (expiredChanged) await store.save(data);
      res.status(400).json({ error: 'This password reset request has expired.' });
      return;
    }
    if (resetReq.status !== 'pending') {
      if (expiredChanged) await store.save(data);
      res.status(400).json({ error: `Request is already ${resetReq.status}.` });
      return;
    }

    if (!resetReq.matchedBuiltinKey && !resetReq.matchedUserId) {
      if (expiredChanged) await store.save(data);
      res.status(400).json({ error: 'Cannot approve: no matching account for this request.' });
      return;
    }

    const newSalt = crypto.randomBytes(16).toString('hex');
    const newHashHex = scryptHash(temporaryPassword, newSalt).toString('hex');

    if (resetReq.matchedBuiltinKey) {
      const bKey: BuiltinKey = resetReq.matchedBuiltinKey === 'matin' ? 'matin' : 'navid';
      const resolved = resolveBuiltinAccount(bKey, data.builtinAdminOverrides);
      const existingOv = data.builtinAdminOverrides.find((o) => o.builtinKey === bKey);
      if (existingOv) {
        existingOv.salt = newSalt;
        existingOv.hashHex = newHashHex;
        existingOv.updatedAt = now;
      } else {
        data.builtinAdminOverrides.push({
          builtinKey: bKey,
          username: resolved.username,
          gmail: resolved.gmail,
          salt: newSalt,
          hashHex: newHashHex,
          updatedAt: now,
        });
      }
      data.sessions = data.sessions.filter(
        (s) =>
          getSessionBuiltinKey(s) !== bKey &&
          s.accountKey !== bKey &&
          s.username.toLowerCase() !== resolved.username.toLowerCase()
      );
    } else {
      const user = data.users.find((u) => u.id === resetReq.matchedUserId);
      if (!user) {
        if (expiredChanged) await store.save(data);
        res.status(404).json({ error: 'Matched user account no longer exists.' });
        return;
      }
      user.salt = newSalt;
      user.hashHex = newHashHex;
      user.updatedAt = now;
      data.sessions = data.sessions.filter(
        (s) => s.accountKey !== user.gmail && s.username !== user.username
      );
    }

    resetReq.status = 'done';
    resetReq.updatedAt = now;
    resetReq.resolvedAt = now;
    await store.save(data);
    res.status(200).json({
      ok: true,
      request: adminPasswordResetView(resetReq, data),
    });
  });

  app.post('/api/admin/password-reset-requests/:id/reject', async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const now = Date.now();
    const data = await store.load();
    const resetReq = data.passwordResetRequests.find((r) => r.id === req.params.id);
    if (!resetReq) {
      if (expirePendingPasswordResets(data, now)) await store.save(data);
      res.status(404).json({ error: 'Password reset request not found' });
      return;
    }

    const wasExpired = resetReq.status === 'pending' && resetReq.expiresAt <= now;
    const expiredChanged = expirePendingPasswordResets(data, now);
    if (wasExpired) {
      if (expiredChanged) await store.save(data);
      res.status(400).json({ error: 'This password reset request has expired.' });
      return;
    }
    if (resetReq.status !== 'pending') {
      if (expiredChanged) await store.save(data);
      res.status(400).json({ error: `Request is already ${resetReq.status}.` });
      return;
    }

    resetReq.status = 'rejected';
    resetReq.updatedAt = now;
    resetReq.resolvedAt = now;
    await store.save(data);
    res.status(200).json({
      ok: true,
      request: adminPasswordResetView(resetReq, data),
    });
  });

  // ---------------------------------------------------------- admin web panel
  // Connected admin UI (replaces the old artifact's separate registry for
  // the free route). The artifact admin-panel-simatic-lad is NOT modified.
  // The panel file is read from disk, so resolve it from several candidate
  // locations: in source layout it sits next to this file (server/); in a
  // bundled serverless function (Netlify included_files / Vercel
  // includeFiles) it may be under server/ relative to the bundle dir.
  const adminPageCandidates = [
    path.resolve(appDir, 'admin.html'),
    path.resolve(appDir, 'server', 'admin.html'),
    path.resolve(process.cwd(), 'server', 'admin.html'),
    path.resolve(process.cwd(), 'admin.html'),
  ];
  const adminPage = adminPageCandidates.find((p) => fs.existsSync(p)) ?? adminPageCandidates[0];
  app.get('/admin', (_req, res) => {
    // Anti-clickjacking: the admin panel must never load inside an iframe.
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (fs.existsSync(adminPage)) res.sendFile(adminPage);
    else res.status(404).json({ error: 'Admin panel not found' });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  return { app, storeKind: store.kind };
}
