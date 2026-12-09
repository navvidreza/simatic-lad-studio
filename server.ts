/// <reference types="node" />
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AccountRecord {
  username: string;
  salt: string;
  hashHex: string;
  isVip: boolean;
}

interface SessionRecord {
  username: string;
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
      'de52666e3b21593e251c1c269f97dabb482c62c44a52d00adffee1776ea44acf95518590d2b3f67a6194521a855c109faa20c76b7d1772c28f072742d6bf918b',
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

// Dummy account record used when username is not found so scrypt timing stays consistent.
const DUMMY_SALT = '0123456789abcdef0123456789abcdef';
const DUMMY_HASH = Buffer.alloc(64, 0xaa);

const accounts: AccountRecord[] = DEFAULT_ACCOUNTS;

// In-memory session store (cleared on logout or server restart; never written to browser storage)
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_SESSIONS = 500;
const sessions = new Map<string, SessionRecord>();

// Simple per-IP failed login rate limiter (25 failed attempts per 60 seconds)
const RATE_WINDOW_MS = 60 * 1000;
const MAX_FAILED_ATTEMPTS = 25;
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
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
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length > 0 ? token : null;
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [tok, rec] of sessions.entries()) {
    if (now >= rec.expiresAt) {
      sessions.delete(tok);
    }
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
}

function verifyCredentials(rawUsername: string, rawPassword: string): AccountRecord | null {
  const normalizedUsername = rawUsername.trim().toLowerCase();
  const account = accounts.find((a) => a.username === normalizedUsername) ?? null;

  const salt = account ? account.salt : DUMMY_SALT;
  const expected = account ? Buffer.from(account.hashHex, 'hex') : DUMMY_HASH;
  const derived = crypto.scryptSync(rawPassword, salt, 64);

  const hashesMatch =
    derived.length === expected.length && crypto.timingSafeEqual(derived, expected);

  if (!account || !hashesMatch) {
    return null;
  }
  return account;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  // Prevent caching of auth responses
  app.use('/api/auth', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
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

    const matched = verifyCredentials(username, password);
    if (!matched) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Wrong username or password' });
      return;
    }

    clearFailedAttempts(ip);
    pruneExpiredSessions();

    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    sessions.set(token, {
      username: matched.username,
      isVip: matched.isVip,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });

    res.status(200).json({
      token,
      username: matched.username,
      isVip: matched.isVip,
    });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const session = sessions.get(token);
    if (!session || Date.now() >= session.expiresAt) {
      if (session) sessions.delete(token);
      res.status(401).json({ error: 'Session expired' });
      return;
    }
    res.status(200).json({ username: session.username, isVip: session.isVip });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      sessions.delete(token);
    }
    res.status(200).json({ ok: true });
  });

  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`SIMATIC LAD Studio Mobile server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
