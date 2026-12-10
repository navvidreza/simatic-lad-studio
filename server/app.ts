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
import { createStore, type Store, type StoreData, type StoredUser } from './store.ts';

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

interface AccountRecord {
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
    username: 'navid',
    salt: 'c0fdb07d898f3d2e7e7ceed6cadf1c08',
    hashHex:
      'c6a13e30940f31a849ea34e3f63234a0d194dfa2cccae2e64451df2e18e8169b732271fe0dcdc27424909f922f96c8f9aaebade919a00edb1eb53f9305641bd7',
    isVip: true,
  },
  {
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
    status: u.status,
    expiresAt: u.expiresAt,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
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
  // domain), so the API must allow it. Default allow-list covers the
  // planned hosts; override with CORS_ORIGINS (comma-separated, or "*").
  // Capacitor APK origins must be included: the APK's WebView sends
  // Origin capacitor://localhost (Android) — without it the WebView
  // blocks every API response and sign-up falls back to local-only.
  const corsOrigins = (process.env.CORS_ORIGINS ??
    'https://navvidreza.github.io,https://varaholding.ir,https://www.varaholding.ir,https://simatic-lad-studio.netlify.app,https://simatic-lad-studio.vercel.app,http://localhost:3000,http://localhost:5173,capacitor://localhost,http://localhost,https://localhost')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const corsAll = corsOrigins.includes('*');
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && (corsAll || corsOrigins.includes(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Token');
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

  function verifyBuiltIn(username: string, password: string): AccountRecord | null {
    const normalized = username.trim().toLowerCase();
    const account = DEFAULT_ACCOUNTS.find((a) => a.username === normalized) ?? null;
    const salt = account ? account.salt : DUMMY_SALT;
    const expected = account ? Buffer.from(account.hashHex, 'hex') : DUMMY_HASH;
    const derived = scryptHash(password, salt);
    const ok = derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    return account && ok ? account : null;
  }

  // Admin auth: a navid/matin session, or the ADMIN_TOKEN bootstrap secret.
  // The token is compared in constant time (sha256 + timingSafeEqual),
  // never with ===, so the comparison time cannot leak the secret.
  async function requireAdmin(req: Request, res: Response): Promise<boolean> {
    const adminToken = process.env.ADMIN_TOKEN ?? '';
    const supplied = req.headers['x-admin-token'];
    if (adminToken && typeof supplied === 'string') {
      const a = crypto.createHash('sha256').update(supplied).digest();
      const b = crypto.createHash('sha256').update(adminToken).digest();
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
    }
    const token = extractBearerToken(req);
    if (token) {
      const session = await findSession(token);
      if (session && ADMIN_USERNAMES.has(session.username.toLowerCase())) return true;
    }
    res.status(403).json({ error: 'Admin access required' });
    return false;
  }

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true, store: store.kind, time: new Date().toISOString() });
  });

  // Username rules (sign-up + admin create): 3-20 chars, lowercase
  // letters, digits or underscore. Usernames are unique across all
  // accounts, including the built-in navid/matin accounts.
  const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;
  function usernameTaken(data: { users: StoredUser[] }, username: string): boolean {
    const u = username.toLowerCase();
    if (ADMIN_USERNAMES.has(u)) return true;
    return data.users.some((x) => x.username.toLowerCase() === u);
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
    if (usernameTaken(data, username)) {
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

    // Built-in operators: always approved, VIP, admins.
    const builtIn = verifyBuiltIn(username, password);
    if (builtIn) {
      clearFailedAttempts(ip);
      const token = await createSession(builtIn.username, builtIn.username, true);
      res.status(200).json({ token, username: builtIn.username, fullName: builtIn.username, isVip: true });
      return;
    }

    // Stored (signed-up) users: must be approved, not suspended/rejected/expired.
    const data = await store.load();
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
        res.status(200).json({ token, username: user.username, fullName: user.fullName || user.gmail, isVip: user.isVip });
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
    // isVip comes from the live user record, not from the session stored
    // at login time, so an admin VIP change applies at once instead of
    // waiting up to 12 hours for the session to expire.
    if (!ADMIN_USERNAMES.has(session.username.toLowerCase())) {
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
      res.status(200).json({ username: user.username, fullName: user.fullName, isVip: user.isVip });
      return;
    }
    res.status(200).json({ username: session.username, fullName: session.username, isVip: session.isVip });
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
    if (body?.isVip === true) user.isVip = true;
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
    if (typeof body?.isVip === 'boolean') user.isVip = body.isVip;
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
    if (usernameTaken(data, username)) {
      res.status(409).json({ error: 'This username is already taken. Please choose another one.', errorCode: 'username_taken' });
      return;
    }
    if (data.users.some((u) => u.gmail === gmail)) {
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

  return { app, storeKind: store.kind };
}
