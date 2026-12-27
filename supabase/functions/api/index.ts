/// <reference types="node" />
// Supabase Edge Function (`api`) for SIMATIC LAD Studio Mobile.
// Deploy with: supabase functions deploy api --no-verify-jwt
// Required secrets/env (auto-injected by Supabase Edge Runtime):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Optional env:
//   CORS_ORIGINS (comma-separated), ADMIN_TOKEN
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve: (handler: (req: Request) => Response | Promise<Response>) => void;
};

interface StoredUserRow {
  id: string;
  full_name: string;
  gmail: string;
  username: string;
  salt: string;
  hash_hex: string;
  is_vip: boolean;
  vip_requested: boolean;
  vip_requested_at?: number | null;
  status: 'pending' | 'approved' | 'suspended' | 'rejected';
  expires_at: number | null;
  created_at: number;
  updated_at: number;
  phone?: string | null;
  phone_verified_at?: number | null;
}

interface StoredSessionRow {
  token_hash: string;
  username: string;
  account_key: string;
  is_vip: boolean;
  created_at: number;
  expires_at: number;
}

interface BuiltinAdminOverrideRow {
  builtin_key: 'navid' | 'matin';
  username: string;
  gmail: string | null;
  salt: string | null;
  hash_hex: string | null;
  updated_at: number;
}

type ProfileChangeRequestStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';

interface ProfileChangeRequestRow {
  id: string;
  requester_type: 'user' | 'builtin_admin';
  requester_id: string;
  current_username: string;
  current_gmail: string | null;
  requested_username: string | null;
  requested_gmail: string | null;
  status: ProfileChangeRequestStatus;
  rejection_reason: string | null;
  created_at: number;
  decided_at: number | null;
  decided_by: string | null;
}

type PasswordResetRequestStatus = 'pending' | 'approved' | 'rejected' | 'done';

interface PasswordResetRequestRow {
  id: string;
  identifier: string;
  matched_user_id: string | null;
  matched_builtin_key: 'navid' | 'matin' | null;
  ip_hash: string | null;
  status: PasswordResetRequestStatus;
  created_at: number;
  updated_at: number;
  expires_at: number;
  resolved_at: number | null;
}

type BuiltinKey = 'navid' | 'matin';

interface BuiltInAccount {
  builtinKey: BuiltinKey;
  username: string;
  salt: string;
  hashHex: string;
  isVip: boolean;
}

const DEFAULT_ACCOUNTS: BuiltInAccount[] = [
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
const DUMMY_SALT = '0123456789abcdef0123456789abcdef';
const DUMMY_HASH = Buffer.alloc(64, 0);
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;
const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;

const RESET_EXPIRY_MS = 72 * 60 * 60 * 1000;
const RESET_RATE_WINDOW_MS = 60 * 60 * 1000;
const RESET_MAX_PER_IDENTIFIER_PER_HOUR = 5;
const RESET_MAX_PER_IP_PER_HOUR = 20;
const RESET_GENERIC_MESSAGE = 'If the account exists, your request was sent to the admin';

const DEFAULT_CORS_ORIGINS = [
  'https://navvidreza.github.io',
  'https://varaholding.ir',
  'https://www.varaholding.ir',
  'https://simatic-lad-studio.netlify.app',
  'https://simatic-lad-studio.vercel.app',
  'http://localhost:3000',
  'http://localhost:5173',
  'capacitor://localhost',
  'http://localhost',
  'https://localhost',
];

function isAllowedOrigin(origin: string): boolean {
  const extra = (Deno.env.get('CORS_ORIGINS') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (extra.includes('*')) return true;
  if (DEFAULT_CORS_ORIGINS.includes(origin) || extra.includes(origin)) return true;
  try {
    const parsed = new URL(origin);
    return (
      parsed.protocol === 'https:' &&
      /^ais-(dev|pre)-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i.test(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get('origin');
  if (!origin || !isAllowedOrigin(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Token, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  };
}

function jsonResponse(
  req: Request,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeadersFor(req),
      ...extraHeaders,
    },
  });
}

// Normalize an Iranian mobile to 09xxxxxxxxx. Accepts Persian/Arabic
// digits, spaces/dashes, +98 / 0098 / 98 prefixes and bare 9xxxxxxxxx.
// (Same helper as the deployed server function; login by mobile number.)
function normalizeIranMobile(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let d = raw.trim()
    .replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
    .replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/[\s\-()]/g, '');
  if (d.startsWith('+98')) d = '0' + d.slice(3);
  else if (d.startsWith('0098')) d = '0' + d.slice(4);
  else if (/^98\d{10}$/.test(d)) d = '0' + d.slice(2);
  else if (/^9\d{9}$/.test(d)) d = '0' + d;
  return /^09\d{9}$/.test(d) ? d : null;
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

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.get('authorization');
  if (auth && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    return token.length > 0 ? token : null;
  }
  return null;
}

function getClientIp(req: Request): string {
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp && cfIp.trim()) return cfIp.trim();
  const realIp = req.headers.get('x-real-ip');
  if (realIp && realIp.trim()) return realIp.trim();
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd && fwd.trim()) return fwd.split(',')[0].trim();
  return 'unknown';
}

function getSessionBuiltinKey(session: StoredSessionRow): BuiltinKey | null {
  const keyLower = session.account_key.trim().toLowerCase();
  if (keyLower === 'navid' || keyLower === 'matin') return keyLower;
  const userLower = session.username.trim().toLowerCase();
  if (userLower === 'navid' || userLower === 'matin') return userLower;
  return null;
}

function resolveBuiltinAccount(
  builtinKey: BuiltinKey,
  overrides: BuiltinAdminOverrideRow[]
) {
  const base = DEFAULT_ACCOUNTS.find((a) => a.builtinKey === builtinKey)!;
  const ov = overrides.find((o) => o.builtin_key === builtinKey);
  return {
    builtinKey,
    username: ov?.username?.trim() ? ov.username.trim().toLowerCase() : base.username,
    gmail: ov?.gmail ? ov.gmail.trim().toLowerCase() : null,
    salt: ov?.salt || base.salt,
    hashHex: ov?.hash_hex || base.hashHex,
    isVip: true,
  };
}

function verifyBuiltIn(
  identifier: string,
  password: string,
  overrides: BuiltinAdminOverrideRow[]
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

function publicUser(u: StoredUserRow) {
  return {
    id: u.id,
    fullName: u.full_name,
    gmail: u.gmail,
    username: u.username,
    isVip: u.is_vip,
    vipRequested: u.vip_requested,
    vipRequestedAt: u.vip_requested_at ?? null,
    status: u.status,
    expiresAt: u.expires_at,
    createdAt: u.created_at,
    updatedAt: u.updated_at,
  };
}

function publicProfileChangeRequest(r: ProfileChangeRequestRow | null | undefined) {
  if (!r) return null;
  return {
    id: r.id,
    requestedUsername: r.requested_username ?? null,
    requestedGmail: r.requested_gmail ?? null,
    currentUsername: r.current_username,
    currentGmail: r.current_gmail ?? null,
    status: r.status,
    rejectionReason: r.rejection_reason ?? null,
    createdAt: Number(r.created_at),
    decidedAt: r.decided_at != null ? Number(r.decided_at) : null,
  };
}

async function rest<T>(table: string, query: string, init?: RequestInit): Promise<T[]> {
  const baseUrl = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!baseUrl || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }
  const res = await fetch(`${baseUrl}/rest/v1/${table}${query}`, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Supabase ${table} ${res.status}: ${text.slice(0, 300)}`);
  }
  const text = await res.text();
  return text ? (JSON.parse(text) as T[]) : [];
}

async function restOptional<T>(
  table: string,
  query: string,
  init?: RequestInit
): Promise<T[]> {
  try {
    return await rest<T>(table, query, init);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes(' 404:') || msg.includes('PGRST205') || msg.includes('42P01')) {
      return [];
    }
    throw err;
  }
}

async function expirePendingPasswordResets(now: number): Promise<void> {
  await restOptional<PasswordResetRequestRow>(
    'password_reset_requests',
    `?status=eq.pending&expires_at=lte.${now}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'rejected',
        updated_at: now,
        resolved_at: now,
      }),
    }
  );
}

function adminPasswordResetView(
  r: PasswordResetRequestRow,
  users: StoredUserRow[],
  overrides: BuiltinAdminOverrideRow[]
) {
  let matchedType: 'user' | 'builtin_admin' | 'unmatched' = 'unmatched';
  let matchedUsername: string | null = null;
  let matchedGmail: string | null = null;
  let matchedFullName: string | null = null;
  let matchedBuiltinKey: BuiltinKey | null = null;
  let matchedUserStatus: string | null = null;

  if (r.matched_builtin_key) {
    const bKey: BuiltinKey = r.matched_builtin_key === 'matin' ? 'matin' : 'navid';
    const resolved = resolveBuiltinAccount(bKey, overrides);
    matchedType = 'builtin_admin';
    matchedBuiltinKey = bKey;
    matchedUsername = resolved.username;
    matchedGmail = resolved.gmail;
    matchedFullName = `Admin (${bKey})`;
    matchedUserStatus = 'admin';
  } else if (r.matched_user_id) {
    const u = users.find((x) => x.id === r.matched_user_id);
    if (u) {
      matchedType = 'user';
      matchedUsername = u.username;
      matchedGmail = u.gmail;
      matchedFullName = u.full_name;
      matchedUserStatus = u.status;
    }
  }

  return {
    id: r.id,
    identifier: r.identifier,
    status: r.status,
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    expiresAt: Number(r.expires_at),
    resolvedAt: r.resolved_at != null ? Number(r.resolved_at) : null,
    matchedType,
    matchedBuiltinKey,
    matchedUsername,
    matchedGmail,
    matchedFullName,
    matchedUserStatus,
  };
}

async function findLatestChangeRequest(
  requesterType: 'user' | 'builtin_admin',
  requesterId: string
): Promise<ProfileChangeRequestRow | null> {
  const rows = await restOptional<ProfileChangeRequestRow>(
    'profile_change_requests',
    `?requester_type=eq.${encodeURIComponent(requesterType)}&requester_id=eq.${encodeURIComponent(
      requesterId
    )}&order=created_at.desc&limit=1`
  );
  return rows[0] ?? null;
}

async function isUsernameTaken(
  candidateUsername: string,
  opts?: { excludeUserId?: string; excludeBuiltinKey?: BuiltinKey }
): Promise<boolean> {
  const u = candidateUsername.toLowerCase();
  if (ADMIN_USERNAMES.has(u) && opts?.excludeBuiltinKey !== u) return true;
  const userQuery = opts?.excludeUserId
    ? `?username=eq.${encodeURIComponent(u)}&id=neq.${encodeURIComponent(opts.excludeUserId)}&limit=1`
    : `?username=eq.${encodeURIComponent(u)}&limit=1`;
  const existingUsers = await rest<StoredUserRow>('app_users', userQuery);
  if (existingUsers.length > 0) return true;
  const overrides = await restOptional<BuiltinAdminOverrideRow>(
    'builtin_admin_overrides',
    '?select=*'
  );
  for (const acc of DEFAULT_ACCOUNTS) {
    if (acc.builtinKey === opts?.excludeBuiltinKey) continue;
    const resolved = resolveBuiltinAccount(acc.builtinKey, overrides);
    if (resolved.username.toLowerCase() === u) return true;
  }
  return false;
}

async function isGmailTaken(
  candidateGmail: string,
  opts?: { excludeUserId?: string; excludeBuiltinKey?: BuiltinKey }
): Promise<boolean> {
  const g = candidateGmail.toLowerCase();
  if (ADMIN_USERNAMES.has(g)) return true;
  const userQuery = opts?.excludeUserId
    ? `?gmail=eq.${encodeURIComponent(g)}&id=neq.${encodeURIComponent(opts.excludeUserId)}&limit=1`
    : `?gmail=eq.${encodeURIComponent(g)}&limit=1`;
  const existingUsers = await rest<StoredUserRow>('app_users', userQuery);
  if (existingUsers.length > 0) return true;
  const overrides = await restOptional<BuiltinAdminOverrideRow>(
    'builtin_admin_overrides',
    '?select=*'
  );
  for (const ov of overrides) {
    if (ov.builtin_key === opts?.excludeBuiltinKey) continue;
    if (ov.gmail && ov.gmail.toLowerCase() === g) return true;
  }
  return false;
}

function normalizePath(pathname: string): string {
  // Supabase routes /functions/v1/api/<rest> as /api/<rest> or /<rest>;
  // handle both /api/auth/signup and /auth/signup consistently.
  let p = pathname.replace(/\/+$/, '') || '/';
  const fnIdx = p.indexOf('/functions/v1/api');
  if (fnIdx !== -1) p = p.slice(fnIdx + '/functions/v1/api'.length) || '/';
  while (p.startsWith('/api/')) p = p.slice(4);
  if (p === '/api') p = '/';
  return p;
}

async function findSession(token: string): Promise<StoredSessionRow | null> {
  const rows = await rest<StoredSessionRow>(
    'app_sessions',
    `?token_hash=eq.${encodeURIComponent(hashToken(token))}&limit=1`
  );
  const rec = rows[0];
  if (!rec || Date.now() >= Number(rec.expires_at)) return null;
  return rec;
}

async function getAdminIdentity(req: Request): Promise<string | null> {
  const adminToken = Deno.env.get('ADMIN_TOKEN') ?? '';
  const supplied = req.headers.get('x-admin-token');
  if (adminToken && supplied) {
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

async function requireAdmin(req: Request): Promise<boolean> {
  return Boolean(await getAdminIdentity(req));
}

async function readJsonBody(req: Request): Promise<Record<string, unknown> | null> {
  const text = await req.text();
  if (text.length > 16 * 1024) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeadersFor(req) });
  }

  const route = normalizePath(new URL(req.url).pathname);
  const noStore: Record<string, string> = route.startsWith('/auth/') || route.startsWith('/projects/')
    ? { 'Cache-Control': 'no-store' }
    : {};

  try {
    if (req.method === 'GET' && route === '/keepalive') {
      await rest('app_users', '?select=id&limit=1');
      return jsonResponse(req, 200, { ok: true });
    }

    if (req.method === 'GET' && route === '/health') {
      return jsonResponse(req, 200, {
        ok: true,
        store: 'supabase',
        time: new Date().toISOString(),
      });
    }

    if (req.method === 'POST' && route === '/projects/sync') {
      const token = extractBearerToken(req);
      if (!token) return jsonResponse(req, 403, { error: 'برای همگام‌سازی پروژه‌ها وارد حساب شوید.', errorCode: 'not_authenticated' }, noStore);
      const session = await findSession(token);
      if (!session) return jsonResponse(req, 403, { error: 'نشست شما تمام شده است؛ دوباره وارد شوید.', errorCode: 'session_expired' }, noStore);
      const accountKey = String(session.account_key || session.username).trim().toLowerCase();
      const body = await readJsonBody(req);
      const incoming = Array.isArray(body?.projects) ? body.projects.slice(0, 200) : [];
      const tombstones = Array.isArray(body?.tombstones) ? body.tombstones.slice(0, 200) : [];
      const existing = await rest<any>('user_projects', `?account_key=eq.${encodeURIComponent(accountKey)}&limit=500`);
      const byId = new Map<string, any>(existing.map((r: any) => [r.project_id, r]));
      for (const p of incoming) {
        if (!p || typeof p.id !== 'string' || typeof p.name !== 'string' || !p.snapshot || !Array.isArray(p.snapshot.networks)) continue;
        const updatedAt = Number(p.updatedAt) || 0;
        const cur = byId.get(p.id);
        if (cur && Number(cur.updated_at) >= updatedAt && !cur.deleted_at) continue;
        if (cur?.deleted_at && Number(cur.deleted_at) >= updatedAt) continue;
        const row = { account_key: accountKey, project_id: p.id, name: p.name.slice(0, 200), snapshot: p.snapshot, updated_at: updatedAt, deleted_at: null };
        await rest('user_projects', '?on_conflict=account_key,project_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
        byId.set(p.id, row);
      }
      for (const t of tombstones) {
        if (!t || typeof t.id !== 'string' || typeof t.deletedAt !== 'number') continue;
        const cur = byId.get(t.id);
        if (cur && Number(cur.updated_at) > t.deletedAt) continue;
        const row = { account_key: accountKey, project_id: t.id, name: cur?.name || '', snapshot: cur?.snapshot || { networks: [], symbols: {} }, updated_at: cur ? Number(cur.updated_at) : t.deletedAt, deleted_at: t.deletedAt };
        await rest('user_projects', '?on_conflict=account_key,project_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
        byId.set(t.id, row);
      }
      const projects = [...byId.values()]
        .filter((r: any) => !r.deleted_at)
        .map((r: any) => ({ id: r.project_id, name: r.name, updatedAt: Number(r.updated_at), snapshot: r.snapshot }))
        .sort((a: any, b: any) => b.updatedAt - a.updatedAt);
      return jsonResponse(req, 200, { ok: true, projects }, noStore);
    }

    if (req.method === 'POST' && route === '/auth/signup') {
      const body = await readJsonBody(req);
      const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
      const gmail = typeof body?.gmail === 'string' ? body.gmail.trim().toLowerCase() : '';
      const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      const vipRequested = body?.isVip === true;

      if (!fullName || fullName.length > 100) {
        return jsonResponse(req, 400, { error: 'Please enter your full name.' }, noStore);
      }
      if (!USERNAME_REGEX.test(username)) {
        return jsonResponse(
          req,
          400,
          { error: 'Please choose a username: 3-20 characters, letters, numbers or underscore.' },
          noStore
        );
      }
      if (!GMAIL_REGEX.test(gmail)) {
        return jsonResponse(req, 400, { error: 'Please enter a valid @gmail.com address.' }, noStore);
      }
      if (!password || password.length < 6 || password.length > 200) {
        return jsonResponse(req, 400, { error: 'Password must be at least 6 characters.' }, noStore);
      }
      if (await isUsernameTaken(username)) {
        return jsonResponse(
          req,
          409,
          { error: 'This username is already taken. Please choose another one.', errorCode: 'username_taken' },
          noStore
        );
      }

      const byGmail = await rest<StoredUserRow>(
        'app_users',
        `?gmail=eq.${encodeURIComponent(gmail)}&limit=1`
      );
      if (byGmail.length > 0) {
        if (byGmail[0].status === 'pending') {
          return jsonResponse(
            req,
            200,
            { ok: true, status: 'pending', message: 'Registration already received; waiting for approval.' },
            noStore
          );
        }
        return jsonResponse(req, 409, { error: 'This Gmail is already registered.' }, noStore);
      }
      if (await isGmailTaken(gmail)) {
        return jsonResponse(req, 409, { error: 'This Gmail is already registered.' }, noStore);
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const hashHex = scryptHash(password, salt).toString('hex');
      const now = Date.now();
      const row: StoredUserRow = {
        id: newId('usr'),
        full_name: fullName,
        gmail,
        username,
        salt,
        hash_hex: hashHex,
        is_vip: false,
        vip_requested: vipRequested,
        status: 'pending',
        expires_at: null,
        created_at: now,
        updated_at: now,
      };
      await rest<StoredUserRow>('app_users', '', {
        method: 'POST',
        body: JSON.stringify(row),
      });
      return jsonResponse(
        req,
        201,
        {
          ok: true,
          status: 'pending',
          message: 'Registration received. Navid must approve it before you can sign in.',
        },
        noStore
      );
    }

    if (req.method === 'POST' && route === '/auth/login') {
      const body = await readJsonBody(req);
      const username = typeof body?.username === 'string' ? body.username : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      if (!username.trim() || !password || username.length > 100 || password.length > 200) {
        return jsonResponse(req, 401, { error: 'Wrong username or password' }, noStore);
      }

      const overrides = await restOptional<BuiltinAdminOverrideRow>(
        'builtin_admin_overrides',
        '?select=*'
      );
      const builtIn = verifyBuiltIn(username, password, overrides);
      if (builtIn) {
        const token = crypto.randomBytes(32).toString('hex');
        const now = Date.now();
        await rest<StoredSessionRow>('app_sessions', '', {
          method: 'POST',
          body: JSON.stringify({
            token_hash: hashToken(token),
            username: builtIn.username,
            account_key: builtIn.builtinKey,
            is_vip: true,
            created_at: now,
            expires_at: now + SESSION_TTL_MS,
          }),
        });
        const latestReq = await findLatestChangeRequest('builtin_admin', builtIn.builtinKey);
        return jsonResponse(
          req,
          200,
          {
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
          },
          noStore
        );
      }

      const identifier = username.trim().toLowerCase();
      const loginPhone = normalizeIranMobile(username);
      const rows = await rest<StoredUserRow>(
        'app_users',
        loginPhone
          ? `?or=(gmail.eq.${encodeURIComponent(identifier)},username.eq.${encodeURIComponent(identifier)},phone.eq.${encodeURIComponent(loginPhone)})&limit=1`
          : `?or=(gmail.eq.${encodeURIComponent(identifier)},username.eq.${encodeURIComponent(identifier)})&limit=1`
      );
      const user = rows[0];
      if (user) {
        const derived = scryptHash(password, user.salt);
        const expected = Buffer.from(user.hash_hex, 'hex');
        if (derived.length === expected.length && crypto.timingSafeEqual(derived, expected)) {
          if (user.status === 'pending') {
            return jsonResponse(
              req,
              403,
              { error: 'Your registration is waiting for approval.', errorCode: 'pending_approval' },
              noStore
            );
          }
          if (user.status === 'suspended') {
            return jsonResponse(
              req,
              403,
              { error: 'This account is suspended.', errorCode: 'suspended' },
              noStore
            );
          }
          if (user.status === 'rejected') {
            return jsonResponse(
              req,
              403,
              { error: 'This registration was rejected.', errorCode: 'rejected' },
              noStore
            );
          }
          if (user.expires_at != null && Date.now() >= Number(user.expires_at)) {
            return jsonResponse(
              req,
              403,
              { error: 'This account has expired.', errorCode: 'expired' },
              noStore
            );
          }
          const token = crypto.randomBytes(32).toString('hex');
          const now = Date.now();
          await rest<StoredSessionRow>('app_sessions', '', {
            method: 'POST',
            body: JSON.stringify({
              token_hash: hashToken(token),
              username: user.username,
              account_key: user.gmail || user.phone || user.username,
              is_vip: Boolean(user.is_vip),
              created_at: now,
              expires_at: now + SESSION_TTL_MS,
            }),
          });
          const latestReq = await findLatestChangeRequest('user', user.id);
          return jsonResponse(
            req,
            200,
            {
              token,
              username: user.username,
              fullName: user.full_name || user.gmail,
              gmail: user.gmail,
              isVip: Boolean(user.is_vip),
              vipRequested: Boolean(user.vip_requested),
              vipRequestedAt: user.vip_requested_at ?? null,
              status: user.status,
              expiresAt: user.expires_at,
              isBuiltinAdmin: false,
              profileChangeRequest: publicProfileChangeRequest(latestReq),
            },
            noStore
          );
        }
      }

      return jsonResponse(req, 401, { error: 'Wrong username or password' }, noStore);
    }

    if (req.method === 'GET' && route === '/auth/me') {
      const token = extractBearerToken(req);
      if (!token) return jsonResponse(req, 401, { error: 'Not authenticated' }, noStore);
      const session = await findSession(token);
      if (!session) return jsonResponse(req, 401, { error: 'Session expired' }, noStore);

      const builtinKey = getSessionBuiltinKey(session);
      if (builtinKey) {
        const overrides = await restOptional<BuiltinAdminOverrideRow>(
          'builtin_admin_overrides',
          `?builtin_key=eq.${encodeURIComponent(builtinKey)}&limit=1`
        );
        const resolved = resolveBuiltinAccount(builtinKey, overrides);
        const latestReq = await findLatestChangeRequest('builtin_admin', builtinKey);
        return jsonResponse(
          req,
          200,
          {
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
          },
          noStore
        );
      }

      const users = await rest<StoredUserRow>(
        'app_users',
        `?or=(gmail.eq.${encodeURIComponent(session.account_key)},username.eq.${encodeURIComponent(session.username)})&limit=1`
      );
      const user = users[0];
      if (
        !user ||
        user.status !== 'approved' ||
        (user.expires_at != null && Date.now() >= Number(user.expires_at))
      ) {
        await rest('app_sessions', `?token_hash=eq.${encodeURIComponent(hashToken(token))}`, {
          method: 'DELETE',
        });
        return jsonResponse(req, 401, { error: 'Session expired' }, noStore);
      }
      const latestReq = await findLatestChangeRequest('user', user.id);
      return jsonResponse(
        req,
        200,
        {
          username: user.username,
          fullName: user.full_name,
          gmail: user.gmail,
          isVip: Boolean(user.is_vip),
          vipRequested: Boolean(user.vip_requested),
          vipRequestedAt: user.vip_requested_at ?? null,
          status: user.status,
          expiresAt: user.expires_at,
          isBuiltinAdmin: false,
          profileChangeRequest: publicProfileChangeRequest(latestReq),
        },
        noStore
      );
    }

    if (req.method === 'POST' && route === '/auth/profile-change-request') {
      const token = extractBearerToken(req);
      if (!token) return jsonResponse(req, 401, { error: 'Not authenticated' }, noStore);
      const session = await findSession(token);
      if (!session) return jsonResponse(req, 401, { error: 'Session expired' }, noStore);

      const body = await readJsonBody(req);
      const rawUsername = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
      const rawGmail = typeof body?.gmail === 'string' ? body.gmail.trim().toLowerCase() : '';

      if (rawUsername && !USERNAME_REGEX.test(rawUsername)) {
        return jsonResponse(
          req,
          400,
          { error: 'Username must be 3-20 characters: lowercase letters, numbers, or underscore.' },
          noStore
        );
      }
      if (rawGmail && !GMAIL_REGEX.test(rawGmail)) {
        return jsonResponse(req, 400, { error: 'Please enter a valid @gmail.com address.' }, noStore);
      }

      const builtinKey = getSessionBuiltinKey(session);
      let requesterType: 'user' | 'builtin_admin';
      let requesterId: string;
      let currentUsername: string;
      let currentGmail: string | null;
      let excludeUserId: string | undefined;
      let excludeBuiltinKey: BuiltinKey | undefined;

      if (builtinKey) {
        const overrides = await restOptional<BuiltinAdminOverrideRow>(
          'builtin_admin_overrides',
          `?builtin_key=eq.${encodeURIComponent(builtinKey)}&limit=1`
        );
        const resolved = resolveBuiltinAccount(builtinKey, overrides);
        requesterType = 'builtin_admin';
        requesterId = builtinKey;
        currentUsername = resolved.username;
        currentGmail = resolved.gmail;
        excludeBuiltinKey = builtinKey;
      } else {
        const users = await rest<StoredUserRow>(
          'app_users',
          `?or=(gmail.eq.${encodeURIComponent(session.account_key)},username.eq.${encodeURIComponent(session.username)})&limit=1`
        );
        const user = users[0];
        if (
          !user ||
          user.status !== 'approved' ||
          (user.expires_at != null && Date.now() >= Number(user.expires_at))
        ) {
          await rest('app_sessions', `?token_hash=eq.${encodeURIComponent(hashToken(token))}`, {
            method: 'DELETE',
          });
          return jsonResponse(req, 401, { error: 'Session expired' }, noStore);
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
        return jsonResponse(
          req,
          400,
          { error: 'Please enter a new username or Gmail different from your current one.' },
          noStore
        );
      }

      const existingPending = await rest<ProfileChangeRequestRow>(
        'profile_change_requests',
        `?requester_type=eq.${encodeURIComponent(requesterType)}&requester_id=eq.${encodeURIComponent(
          requesterId
        )}&status=eq.pending&limit=1`
      );
      if (existingPending.length > 0) {
        return jsonResponse(
          req,
          409,
          {
            error: 'You already have a pending change request. Withdraw it before submitting another.',
            errorCode: 'request_already_pending',
          },
          noStore
        );
      }

      if (
        requestedUsername &&
        (await isUsernameTaken(requestedUsername, { excludeUserId, excludeBuiltinKey }))
      ) {
        return jsonResponse(
          req,
          409,
          { error: 'This username is already taken. Please choose another one.', errorCode: 'username_taken' },
          noStore
        );
      }
      if (
        requestedGmail &&
        (await isGmailTaken(requestedGmail, { excludeUserId, excludeBuiltinKey }))
      ) {
        return jsonResponse(
          req,
          409,
          { error: 'This Gmail is already registered.', errorCode: 'gmail_taken' },
          noStore
        );
      }

      const record: ProfileChangeRequestRow = {
        id: newId('pcr'),
        requester_type: requesterType,
        requester_id: requesterId,
        current_username: currentUsername,
        current_gmail: currentGmail,
        requested_username: requestedUsername,
        requested_gmail: requestedGmail,
        status: 'pending',
        rejection_reason: null,
        created_at: Date.now(),
        decided_at: null,
        decided_by: null,
      };
      const inserted = await rest<ProfileChangeRequestRow>('profile_change_requests', '', {
        method: 'POST',
        body: JSON.stringify(record),
      });
      return jsonResponse(
        req,
        201,
        {
          ok: true,
          message: 'Change request submitted. Waiting for admin approval.',
          profileChangeRequest: publicProfileChangeRequest(inserted[0] ?? record),
        },
        noStore
      );
    }

    if (
      (req.method === 'POST' && route === '/auth/profile-change-request/withdraw') ||
      (req.method === 'DELETE' && route === '/auth/profile-change-request')
    ) {
      const token = extractBearerToken(req);
      if (!token) return jsonResponse(req, 401, { error: 'Not authenticated' }, noStore);
      const session = await findSession(token);
      if (!session) return jsonResponse(req, 401, { error: 'Session expired' }, noStore);

      const builtinKey = getSessionBuiltinKey(session);
      let requesterType: 'user' | 'builtin_admin';
      let requesterId: string;

      if (builtinKey) {
        requesterType = 'builtin_admin';
        requesterId = builtinKey;
      } else {
        const users = await rest<StoredUserRow>(
          'app_users',
          `?or=(gmail.eq.${encodeURIComponent(session.account_key)},username.eq.${encodeURIComponent(session.username)})&limit=1`
        );
        const user = users[0];
        if (
          !user ||
          user.status !== 'approved' ||
          (user.expires_at != null && Date.now() >= Number(user.expires_at))
        ) {
          await rest('app_sessions', `?token_hash=eq.${encodeURIComponent(hashToken(token))}`, {
            method: 'DELETE',
          });
          return jsonResponse(req, 401, { error: 'Session expired' }, noStore);
        }
        requesterType = 'user';
        requesterId = user.id;
      }

      const pending = await rest<ProfileChangeRequestRow>(
        'profile_change_requests',
        `?requester_type=eq.${encodeURIComponent(requesterType)}&requester_id=eq.${encodeURIComponent(
          requesterId
        )}&status=eq.pending&limit=1`
      );
      const target = pending[0];
      if (!target) {
        return jsonResponse(req, 404, { error: 'No pending change request found.' }, noStore);
      }

      const updated = await rest<ProfileChangeRequestRow>(
        'profile_change_requests',
        `?id=eq.${encodeURIComponent(target.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: 'withdrawn', decided_at: Date.now() }),
        }
      );
      return jsonResponse(
        req,
        200,
        {
          ok: true,
          message: 'Pending change request withdrawn.',
          profileChangeRequest: publicProfileChangeRequest(updated[0] ?? { ...target, status: 'withdrawn' }),
        },
        noStore
      );
    }

    if (req.method === 'POST' && route === '/auth/change-password') {
      const token = extractBearerToken(req);
      if (!token) return jsonResponse(req, 401, { error: 'Not authenticated' }, noStore);
      const session = await findSession(token);
      if (!session) return jsonResponse(req, 401, { error: 'Session expired' }, noStore);

      const body = await readJsonBody(req);
      const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
      if (!currentPassword || currentPassword.length > 200) {
        return jsonResponse(req, 400, { error: 'Please enter your current password.' }, noStore);
      }
      if (!newPassword || newPassword.length < 6 || newPassword.length > 200) {
        return jsonResponse(req, 400, { error: 'New password must be at least 6 characters.' }, noStore);
      }

      const builtinKey = getSessionBuiltinKey(session);
      if (builtinKey) {
        const overrides = await restOptional<BuiltinAdminOverrideRow>(
          'builtin_admin_overrides',
          `?builtin_key=eq.${encodeURIComponent(builtinKey)}&limit=1`
        );
        const resolved = resolveBuiltinAccount(builtinKey, overrides);
        const currentDerived = scryptHash(currentPassword, resolved.salt);
        const currentExpected = Buffer.from(resolved.hashHex, 'hex');
        if (
          currentDerived.length !== currentExpected.length ||
          !crypto.timingSafeEqual(currentDerived, currentExpected)
        ) {
          return jsonResponse(
            req,
            401,
            { error: 'Current password is incorrect.', errorCode: 'wrong_password' },
            noStore
          );
        }

        const newSalt = crypto.randomBytes(16).toString('hex');
        const newHashHex = scryptHash(newPassword, newSalt).toString('hex');
        await rest<BuiltinAdminOverrideRow>(
          'builtin_admin_overrides',
          '?on_conflict=builtin_key',
          {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
            body: JSON.stringify({
              builtin_key: builtinKey,
              username: resolved.username,
              gmail: resolved.gmail,
              salt: newSalt,
              hash_hex: newHashHex,
              updated_at: Date.now(),
            }),
          }
        );
        return jsonResponse(req, 200, { ok: true, message: 'Password updated successfully.' }, noStore);
      }

      const users = await rest<StoredUserRow>(
        'app_users',
        `?or=(gmail.eq.${encodeURIComponent(session.account_key)},username.eq.${encodeURIComponent(session.username)})&limit=1`
      );
      const user = users[0];
      if (
        !user ||
        user.status !== 'approved' ||
        (user.expires_at != null && Date.now() >= Number(user.expires_at))
      ) {
        await rest('app_sessions', `?token_hash=eq.${encodeURIComponent(hashToken(token))}`, {
          method: 'DELETE',
        });
        return jsonResponse(req, 401, { error: 'Session expired' }, noStore);
      }

      const currentDerived = scryptHash(currentPassword, user.salt);
      const currentExpected = Buffer.from(user.hash_hex, 'hex');
      if (
        currentDerived.length !== currentExpected.length ||
        !crypto.timingSafeEqual(currentDerived, currentExpected)
      ) {
        return jsonResponse(
          req,
          401,
          { error: 'Current password is incorrect.', errorCode: 'wrong_password' },
          noStore
        );
      }

      const newSalt = crypto.randomBytes(16).toString('hex');
      await rest('app_users', `?id=eq.${encodeURIComponent(user.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          salt: newSalt,
          hash_hex: scryptHash(newPassword, newSalt).toString('hex'),
          updated_at: Date.now(),
        }),
      });
      return jsonResponse(req, 200, { ok: true, message: 'Password updated successfully.' }, noStore);
    }

    if (req.method === 'POST' && route === '/auth/password-reset-request') {
      const body = await readJsonBody(req);
      const rawIdentifier = typeof body?.identifier === 'string' ? body.identifier : '';
      const identifier = rawIdentifier.trim().toLowerCase();

      if (!identifier || identifier.length > 200) {
        return jsonResponse(req, 400, { error: 'Please enter your username or Gmail.' }, noStore);
      }

      const now = Date.now();
      await expirePendingPasswordResets(now);

      const overrides = await restOptional<BuiltinAdminOverrideRow>(
        'builtin_admin_overrides',
        '?select=*'
      );
      let matchedBuiltinKey: BuiltinKey | null = null;
      let matchedUserId: string | null = null;

      for (const acc of DEFAULT_ACCOUNTS) {
        const resolved = resolveBuiltinAccount(acc.builtinKey, overrides);
        if (
          resolved.username.toLowerCase() === identifier ||
          (resolved.gmail && resolved.gmail.toLowerCase() === identifier)
        ) {
          matchedBuiltinKey = resolved.builtinKey;
          break;
        }
      }

      if (!matchedBuiltinKey) {
        const matchedUsers = await rest<StoredUserRow>(
          'app_users',
          `?or=(username.eq.${encodeURIComponent(identifier)},gmail.eq.${encodeURIComponent(
            identifier
          )})&limit=1`
        );
        if (matchedUsers[0]) {
          matchedUserId = matchedUsers[0].id;
        }
      }

      const pendingQuery = matchedBuiltinKey
        ? `?status=eq.pending&matched_builtin_key=eq.${encodeURIComponent(matchedBuiltinKey)}&limit=1`
        : matchedUserId
          ? `?status=eq.pending&matched_user_id=eq.${encodeURIComponent(matchedUserId)}&limit=1`
          : `?status=eq.pending&matched_user_id=is.null&matched_builtin_key=is.null&identifier=eq.${encodeURIComponent(
              identifier
            )}&limit=1`;

      const existingPending = await rest<PasswordResetRequestRow>(
        'password_reset_requests',
        pendingQuery
      );
      if (existingPending.length > 0) {
        return jsonResponse(req, 200, { ok: true, message: RESET_GENERIC_MESSAGE }, noStore);
      }

      const ipHash = hashToken(getClientIp(req));
      const windowStart = now - RESET_RATE_WINDOW_MS;
      const orParts = [`identifier.eq.${encodeURIComponent(identifier)}`];
      if (matchedUserId) orParts.push(`matched_user_id.eq.${encodeURIComponent(matchedUserId)}`);
      if (matchedBuiltinKey) {
        orParts.push(`matched_builtin_key.eq.${encodeURIComponent(matchedBuiltinKey)}`);
      }
      const [recentByIdentifierRows, recentByIpRows] = await Promise.all([
        rest<PasswordResetRequestRow>(
          'password_reset_requests',
          `?created_at=gte.${windowStart}&or=(${orParts.join(',')})&select=id`
        ),
        rest<PasswordResetRequestRow>(
          'password_reset_requests',
          `?created_at=gte.${windowStart}&ip_hash=eq.${encodeURIComponent(ipHash)}&select=id`
        ),
      ]);

      if (
        recentByIdentifierRows.length >= RESET_MAX_PER_IDENTIFIER_PER_HOUR ||
        recentByIpRows.length >= RESET_MAX_PER_IP_PER_HOUR
      ) {
        return jsonResponse(req, 200, { ok: true, message: RESET_GENERIC_MESSAGE }, noStore);
      }

      const record: PasswordResetRequestRow = {
        id: newId('pwr'),
        identifier,
        matched_user_id: matchedUserId,
        matched_builtin_key: matchedBuiltinKey,
        ip_hash: ipHash,
        status: 'pending',
        created_at: now,
        updated_at: now,
        expires_at: now + RESET_EXPIRY_MS,
        resolved_at: null,
      };
      try {
        await rest<PasswordResetRequestRow>('password_reset_requests', '', {
          method: 'POST',
          body: JSON.stringify(record),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes(' 409:') || msg.includes('23505')) {
          return jsonResponse(req, 200, { ok: true, message: RESET_GENERIC_MESSAGE }, noStore);
        }
        throw err;
      }

      return jsonResponse(req, 200, { ok: true, message: RESET_GENERIC_MESSAGE }, noStore);
    }

    if (req.method === 'POST' && route === '/auth/request-vip') {
      const token = extractBearerToken(req);
      if (!token) return jsonResponse(req, 401, { error: 'Not authenticated' }, noStore);
      const session = await findSession(token);
      if (!session) return jsonResponse(req, 401, { error: 'Session expired' }, noStore);

      if (getSessionBuiltinKey(session)) {
        return jsonResponse(
          req,
          200,
          {
            ok: true,
            isVip: true,
            vipRequested: false,
            vipRequestedAt: null,
            message: 'VIP is already active on this admin account.',
          },
          noStore
        );
      }

      const users = await rest<StoredUserRow>(
        'app_users',
        `?or=(gmail.eq.${encodeURIComponent(session.account_key)},username.eq.${encodeURIComponent(session.username)})&limit=1`
      );
      const user = users[0];
      if (
        !user ||
        user.status !== 'approved' ||
        (user.expires_at != null && Date.now() >= Number(user.expires_at))
      ) {
        await rest('app_sessions', `?token_hash=eq.${encodeURIComponent(hashToken(token))}`, {
          method: 'DELETE',
        });
        return jsonResponse(req, 401, { error: 'Session expired' }, noStore);
      }

      if (user.is_vip) {
        return jsonResponse(
          req,
          200,
          {
            ok: true,
            isVip: true,
            vipRequested: false,
            vipRequestedAt: null,
            message: 'VIP is already active on this account.',
          },
          noStore
        );
      }

      const now = Date.now();
      let vipRequestedAt = user.vip_requested_at ?? now;
      if (!user.vip_requested) {
        try {
          await rest('app_users', `?id=eq.${encodeURIComponent(user.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({
              vip_requested: true,
              vip_requested_at: now,
              updated_at: now,
            }),
          });
          vipRequestedAt = now;
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (msg.includes('vip_requested_at')) {
            await rest('app_users', `?id=eq.${encodeURIComponent(user.id)}`, {
              method: 'PATCH',
              body: JSON.stringify({
                vip_requested: true,
                updated_at: now,
              }),
            });
          } else {
            throw err;
          }
        }
      }

      return jsonResponse(
        req,
        200,
        {
          ok: true,
          isVip: false,
          vipRequested: true,
          vipRequestedAt,
          message: 'Request sent, waiting for admin.',
        },
        noStore
      );
    }

    if (req.method === 'POST' && route === '/auth/logout') {
      const token = extractBearerToken(req);
      if (token) {
        await rest('app_sessions', `?token_hash=eq.${encodeURIComponent(hashToken(token))}`, {
          method: 'DELETE',
        });
      }
      return jsonResponse(req, 200, { ok: true }, noStore);
    }

    if (route === '/admin/summary' && req.method === 'GET') {
      if (!(await requireAdmin(req))) return jsonResponse(req, 403, { error: 'Admin access required' });
      const users = await rest<StoredUserRow>('app_users', '?select=*');
      const count = (s: string) => users.filter((u) => u.status === s).length;
      return jsonResponse(req, 200, {
        total: users.length,
        pending: count('pending'),
        approved: count('approved'),
        suspended: count('suspended'),
        rejected: count('rejected'),
        vip: users.filter((u) => u.is_vip && u.status === 'approved').length,
        builtInAdmins: ['navid', 'matin'],
        store: 'supabase',
      });
    }

    if (route === '/admin/users' && req.method === 'GET') {
      if (!(await requireAdmin(req))) return jsonResponse(req, 403, { error: 'Admin access required' });
      const users = await rest<StoredUserRow>('app_users', '?select=*&order=created_at.desc');
      return jsonResponse(req, 200, { users: users.map(publicUser) });
    }

    if (route === '/admin/users' && req.method === 'POST') {
      if (!(await requireAdmin(req))) return jsonResponse(req, 403, { error: 'Admin access required' });
      const body = await readJsonBody(req);
      const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
      const gmail = typeof body?.gmail === 'string' ? body.gmail.trim().toLowerCase() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      let username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
      if (!username) {
        username = gmail.split('@')[0].replace(/[^a-z0-9_]/g, '').slice(0, 20);
        if (username.length < 3) username = `user_${newId('u').slice(-6)}`.slice(0, 20);
      }
      if (!fullName || !GMAIL_REGEX.test(gmail) || !password || password.length < 6) {
        return jsonResponse(req, 400, {
          error: 'Full name, a valid @gmail.com address and a password of 6+ characters are required.',
        });
      }
      if (!USERNAME_REGEX.test(username)) {
        return jsonResponse(req, 400, {
          error: 'Username must be 3-20 characters: letters, numbers or underscore.',
        });
      }
      if (await isUsernameTaken(username)) {
        return jsonResponse(req, 409, {
          error: 'This username is already taken. Please choose another one.',
          errorCode: 'username_taken',
        });
      }
      if (await isGmailTaken(gmail)) {
        return jsonResponse(req, 409, { error: 'This Gmail is already registered.' });
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const now = Date.now();
      const created = await rest<StoredUserRow>('app_users', '', {
        method: 'POST',
        body: JSON.stringify({
          id: newId('usr'),
          full_name: fullName,
          gmail,
          username,
          salt,
          hash_hex: scryptHash(password, salt).toString('hex'),
          is_vip: body?.isVip === true,
          vip_requested: false,
          status: 'approved',
          expires_at:
            typeof body?.expiresInMonths === 'number' && body.expiresInMonths > 0
              ? now + body.expiresInMonths * 30 * 24 * 60 * 60 * 1000
              : null,
          created_at: now,
          updated_at: now,
        }),
      });
      return jsonResponse(req, 201, { user: publicUser(created[0]) });
    }

    const adminUserActionMatch = /^\/admin\/users\/([^/]+)(?:\/(approve|reject|suspend|reactivate|reset-password))?$/.exec(
      route
    );
    if (adminUserActionMatch) {
      if (!(await requireAdmin(req))) return jsonResponse(req, 403, { error: 'Admin access required' });
      const userId = decodeURIComponent(adminUserActionMatch[1]);
      const action = adminUserActionMatch[2] || '';
      const found = await rest<StoredUserRow>('app_users', `?id=eq.${encodeURIComponent(userId)}&limit=1`);
      const user = found[0];
      if (!user) return jsonResponse(req, 404, { error: 'User not found' });

      if (action === 'approve' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const patch: Record<string, unknown> = { status: 'approved', updated_at: Date.now() };
        if (body?.isVip === true) {
          patch.is_vip = true;
          patch.vip_requested = false;
        }
        if (body?.isVip === false) patch.is_vip = false;
        if (typeof body?.expiresInMonths === 'number' && body.expiresInMonths > 0) {
          patch.expires_at = Date.now() + body.expiresInMonths * 30 * 24 * 60 * 60 * 1000;
        }
        if (body?.expiresAt === null) patch.expires_at = null;
        const updated = await rest<StoredUserRow>('app_users', `?id=eq.${encodeURIComponent(userId)}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
        return jsonResponse(req, 200, { user: publicUser(updated[0]) });
      }

      if ((action === 'reject' || action === 'suspend' || action === 'reactivate') && req.method === 'POST') {
        const nextStatus = action === 'reactivate' ? 'approved' : action === 'reject' ? 'rejected' : 'suspended';
        const updated = await rest<StoredUserRow>('app_users', `?id=eq.${encodeURIComponent(userId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus, updated_at: Date.now() }),
        });
        if (nextStatus !== 'approved') {
          await rest(
            'app_sessions',
            `?or=(account_key.eq.${encodeURIComponent(user.gmail)},username.eq.${encodeURIComponent(user.username)})`,
            { method: 'DELETE' }
          );
        }
        return jsonResponse(req, 200, { user: publicUser(updated[0]) });
      }

      if (action === 'reset-password' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const password = typeof body?.password === 'string' ? body.password : '';
        if (!password || password.length < 6) {
          return jsonResponse(req, 400, { error: 'New password must be at least 6 characters.' });
        }
        const salt = crypto.randomBytes(16).toString('hex');
        await rest('app_users', `?id=eq.${encodeURIComponent(userId)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            salt,
            hash_hex: scryptHash(password, salt).toString('hex'),
            updated_at: Date.now(),
          }),
        });
        await rest(
          'app_sessions',
          `?or=(account_key.eq.${encodeURIComponent(user.gmail)},username.eq.${encodeURIComponent(user.username)})`,
          { method: 'DELETE' }
        );
        return jsonResponse(req, 200, { ok: true });
      }

      if (!action && req.method === 'PATCH') {
        const body = await readJsonBody(req);
        const patch: Record<string, unknown> = { updated_at: Date.now() };
        if (typeof body?.fullName === 'string' && body.fullName.trim()) {
          patch.full_name = body.fullName.trim();
        }
        if (typeof body?.isVip === 'boolean') {
          patch.is_vip = body.isVip;
          if (body.isVip) patch.vip_requested = false;
        }
        if (body?.expiresAt === null || typeof body?.expiresAt === 'number') {
          patch.expires_at = body.expiresAt;
        }
        if (typeof body?.status === 'string' && ['pending', 'approved', 'suspended', 'rejected'].includes(body.status)) {
          patch.status = body.status;
          if (body.status !== 'approved') {
            await rest(
              'app_sessions',
              `?or=(account_key.eq.${encodeURIComponent(user.gmail)},username.eq.${encodeURIComponent(user.username)})`,
              { method: 'DELETE' }
            );
          }
        }
        const updated = await rest<StoredUserRow>('app_users', `?id=eq.${encodeURIComponent(userId)}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
        return jsonResponse(req, 200, { user: publicUser(updated[0]) });
      }

      if (!action && req.method === 'DELETE') {
        await rest('app_users', `?id=eq.${encodeURIComponent(userId)}`, { method: 'DELETE' });
        await rest(
          'app_sessions',
          `?or=(account_key.eq.${encodeURIComponent(user.gmail)},username.eq.${encodeURIComponent(user.username)})`,
          { method: 'DELETE' }
        );
        return jsonResponse(req, 200, { ok: true });
      }
    }

    if (route === '/admin/profile-change-requests' && req.method === 'GET') {
      if (!(await requireAdmin(req))) return jsonResponse(req, 403, { error: 'Admin access required' });
      const [allReqs, allUsers] = await Promise.all([
        restOptional<ProfileChangeRequestRow>('profile_change_requests', '?select=*'),
        rest<StoredUserRow>('app_users', '?select=*'),
      ]);
      const sorted = [...allReqs].sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return Number(b.decided_at ?? b.created_at) - Number(a.decided_at ?? a.created_at);
      });
      const requests = sorted.map((r) => {
        const user =
          r.requester_type === 'user'
            ? allUsers.find((u) => u.id === r.requester_id)
            : undefined;
        return {
          ...publicProfileChangeRequest(r)!,
          requesterType: r.requester_type,
          requesterId: r.requester_id,
          requesterLabel:
            r.requester_type === 'builtin_admin'
              ? `Admin (${r.requester_id})`
              : user?.full_name || r.current_username,
          decidedBy: r.decided_by ?? null,
        };
      });
      return jsonResponse(req, 200, { requests });
    }

    const adminPcrMatch = /^\/admin\/profile-change-requests\/([^/]+)\/(approve|reject)$/.exec(
      route
    );
    if (adminPcrMatch && req.method === 'POST') {
      const adminIdentity = await getAdminIdentity(req);
      if (!adminIdentity) return jsonResponse(req, 403, { error: 'Admin access required' });
      const reqId = decodeURIComponent(adminPcrMatch[1]);
      const action = adminPcrMatch[2];
      const found = await rest<ProfileChangeRequestRow>(
        'profile_change_requests',
        `?id=eq.${encodeURIComponent(reqId)}&limit=1`
      );
      const changeReq = found[0];
      if (!changeReq) {
        return jsonResponse(req, 404, { error: 'Profile change request not found' });
      }
      if (changeReq.status !== 'pending') {
        return jsonResponse(req, 400, { error: `Request is already ${changeReq.status}.` });
      }

      if (action === 'reject') {
        const body = await readJsonBody(req);
        const reason =
          typeof body?.reason === 'string' && body.reason.trim()
            ? body.reason.trim().slice(0, 200)
            : null;
        const decidedAt = Date.now();
        await rest<ProfileChangeRequestRow>(
          'profile_change_requests',
          `?id=eq.${encodeURIComponent(reqId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              status: 'rejected',
              rejection_reason: reason,
              decided_at: decidedAt,
              decided_by: adminIdentity,
            }),
          }
        );
        return jsonResponse(req, 200, {
          ok: true,
          request: {
            ...publicProfileChangeRequest({
              ...changeReq,
              status: 'rejected',
              rejection_reason: reason,
              decided_at: decidedAt,
              decided_by: adminIdentity,
            })!,
            requesterType: changeReq.requester_type,
            requesterId: changeReq.requester_id,
            decidedBy: adminIdentity,
          },
        });
      }

      // action === 'approve'
      const excludeUserId =
        changeReq.requester_type === 'user' ? changeReq.requester_id : undefined;
      const excludeBuiltinKey =
        changeReq.requester_type === 'builtin_admin'
          ? (changeReq.requester_id as BuiltinKey)
          : undefined;

      if (
        changeReq.requested_username &&
        (await isUsernameTaken(changeReq.requested_username, {
          excludeUserId,
          excludeBuiltinKey,
        }))
      ) {
        return jsonResponse(req, 409, {
          error: 'Cannot approve: requested username is already taken.',
          errorCode: 'username_taken',
        });
      }
      if (
        changeReq.requested_gmail &&
        (await isGmailTaken(changeReq.requested_gmail, {
          excludeUserId,
          excludeBuiltinKey,
        }))
      ) {
        return jsonResponse(req, 409, {
          error: 'Cannot approve: requested Gmail is already registered.',
          errorCode: 'gmail_taken',
        });
      }

      const now = Date.now();
      if (changeReq.requester_type === 'builtin_admin') {
        const bKey: BuiltinKey = changeReq.requester_id === 'matin' ? 'matin' : 'navid';
        const overrides = await restOptional<BuiltinAdminOverrideRow>(
          'builtin_admin_overrides',
          `?builtin_key=eq.${encodeURIComponent(bKey)}&limit=1`
        );
        const resolved = resolveBuiltinAccount(bKey, overrides);
        const existingOv = overrides[0];
        const nextUsername = changeReq.requested_username ?? resolved.username;
        const nextGmail = changeReq.requested_gmail ?? resolved.gmail;
        await rest<BuiltinAdminOverrideRow>(
          'builtin_admin_overrides',
          '?on_conflict=builtin_key',
          {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
            body: JSON.stringify({
              builtin_key: bKey,
              username: nextUsername,
              gmail: nextGmail,
              salt: existingOv?.salt ?? null,
              hash_hex: existingOv?.hash_hex ?? null,
              updated_at: now,
            }),
          }
        );
        await rest(
          'app_sessions',
          `?or=(account_key.eq.${encodeURIComponent(bKey)},username.eq.${encodeURIComponent(
            resolved.username
          )})`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              account_key: bKey,
              username: nextUsername,
            }),
          }
        );
      } else {
        const users = await rest<StoredUserRow>(
          'app_users',
          `?id=eq.${encodeURIComponent(changeReq.requester_id)}&limit=1`
        );
        const user = users[0];
        if (!user) {
          return jsonResponse(req, 404, { error: 'Requester account no longer exists.' });
        }
        const oldUsername = user.username;
        const oldGmail = user.gmail;
        const nextUsername = changeReq.requested_username ?? user.username;
        const nextGmail = changeReq.requested_gmail ?? user.gmail;
        await rest<StoredUserRow>(
          'app_users',
          `?id=eq.${encodeURIComponent(user.id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              username: nextUsername,
              gmail: nextGmail,
              updated_at: now,
            }),
          }
        );
        await rest(
          'app_sessions',
          `?or=(account_key.eq.${encodeURIComponent(oldGmail)},username.eq.${encodeURIComponent(
            oldUsername
          )})`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              username: nextUsername,
              account_key: nextGmail,
            }),
          }
        );
      }

      await rest<ProfileChangeRequestRow>(
        'profile_change_requests',
        `?id=eq.${encodeURIComponent(reqId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'approved',
            rejection_reason: null,
            decided_at: now,
            decided_by: adminIdentity,
          }),
        }
      );
      return jsonResponse(req, 200, {
        ok: true,
        request: {
          ...publicProfileChangeRequest({
            ...changeReq,
            status: 'approved',
            rejection_reason: null,
            decided_at: now,
            decided_by: adminIdentity,
          })!,
          requesterType: changeReq.requester_type,
          requesterId: changeReq.requester_id,
          decidedBy: adminIdentity,
        },
      });
    }

    if (route === '/admin/password-reset-requests' && req.method === 'GET') {
      if (!(await requireAdmin(req))) return jsonResponse(req, 403, { error: 'Admin access required' });
      const now = Date.now();
      await expirePendingPasswordResets(now);
      const [allResets, allUsers, overrides] = await Promise.all([
        restOptional<PasswordResetRequestRow>('password_reset_requests', '?select=*'),
        rest<StoredUserRow>('app_users', '?select=*'),
        restOptional<BuiltinAdminOverrideRow>('builtin_admin_overrides', '?select=*'),
      ]);
      const sorted = [...allResets].sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return Number(b.created_at) - Number(a.created_at);
      });
      return jsonResponse(req, 200, {
        requests: sorted.map((r) => adminPasswordResetView(r, allUsers, overrides)),
      });
    }

    const adminPwrMatch = /^\/admin\/password-reset-requests\/([^/]+)\/(approve|reject)$/.exec(
      route
    );
    if (adminPwrMatch && req.method === 'POST') {
      if (!(await requireAdmin(req))) return jsonResponse(req, 403, { error: 'Admin access required' });
      const reqId = decodeURIComponent(adminPwrMatch[1]);
      const action = adminPwrMatch[2];
      const now = Date.now();

      if (action === 'approve') {
        const body = await readJsonBody(req);
        const temporaryPassword =
          typeof body?.temporaryPassword === 'string' ? body.temporaryPassword : '';
        if (!temporaryPassword || temporaryPassword.length < 6 || temporaryPassword.length > 200) {
          return jsonResponse(req, 400, {
            error: 'Temporary password must be at least 6 characters.',
          });
        }

        await expirePendingPasswordResets(now);
        const found = await rest<PasswordResetRequestRow>(
          'password_reset_requests',
          `?id=eq.${encodeURIComponent(reqId)}&limit=1`
        );
        const resetReq = found[0];
        if (!resetReq) {
          return jsonResponse(req, 404, { error: 'Password reset request not found' });
        }
        if (Number(resetReq.expires_at) <= now) {
          await rest('password_reset_requests', `?id=eq.${encodeURIComponent(reqId)}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'rejected', updated_at: now, resolved_at: now }),
          });
          return jsonResponse(req, 400, { error: 'This password reset request has expired.' });
        }
        if (resetReq.status !== 'pending') {
          return jsonResponse(req, 400, { error: `Request is already ${resetReq.status}.` });
        }
        if (!resetReq.matched_builtin_key && !resetReq.matched_user_id) {
          return jsonResponse(req, 400, {
            error: 'Cannot approve: no matching account for this request.',
          });
        }

        const newSalt = crypto.randomBytes(16).toString('hex');
        const newHashHex = scryptHash(temporaryPassword, newSalt).toString('hex');

        if (resetReq.matched_builtin_key) {
          const bKey: BuiltinKey = resetReq.matched_builtin_key === 'matin' ? 'matin' : 'navid';
          const overrides = await restOptional<BuiltinAdminOverrideRow>(
            'builtin_admin_overrides',
            `?builtin_key=eq.${encodeURIComponent(bKey)}&limit=1`
          );
          const resolved = resolveBuiltinAccount(bKey, overrides);
          await rest<BuiltinAdminOverrideRow>(
            'builtin_admin_overrides',
            '?on_conflict=builtin_key',
            {
              method: 'POST',
              headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
              body: JSON.stringify({
                builtin_key: bKey,
                username: resolved.username,
                gmail: resolved.gmail,
                salt: newSalt,
                hash_hex: newHashHex,
                updated_at: now,
              }),
            }
          );
          await rest(
            'app_sessions',
            `?or=(account_key.eq.${encodeURIComponent(bKey)},username.eq.${encodeURIComponent(
              resolved.username
            )},username.eq.${encodeURIComponent(bKey)})`,
            { method: 'DELETE' }
          );
        } else {
          const users = await rest<StoredUserRow>(
            'app_users',
            `?id=eq.${encodeURIComponent(resetReq.matched_user_id!)}&limit=1`
          );
          const user = users[0];
          if (!user) {
            return jsonResponse(req, 404, { error: 'Matched user account no longer exists.' });
          }
          await rest('app_users', `?id=eq.${encodeURIComponent(user.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({
              salt: newSalt,
              hash_hex: newHashHex,
              updated_at: now,
            }),
          });
          await rest(
            'app_sessions',
            `?or=(account_key.eq.${encodeURIComponent(user.gmail)},username.eq.${encodeURIComponent(
              user.username
            )})`,
            { method: 'DELETE' }
          );
        }

        const updatedRows = await rest<PasswordResetRequestRow>(
          'password_reset_requests',
          `?id=eq.${encodeURIComponent(reqId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              status: 'done',
              updated_at: now,
              resolved_at: now,
            }),
          }
        );
        const [allUsers, overrides] = await Promise.all([
          rest<StoredUserRow>('app_users', '?select=*'),
          restOptional<BuiltinAdminOverrideRow>('builtin_admin_overrides', '?select=*'),
        ]);
        const finalRow = updatedRows[0] ?? {
          ...resetReq,
          status: 'done' as const,
          updated_at: now,
          resolved_at: now,
        };
        return jsonResponse(req, 200, {
          ok: true,
          request: adminPasswordResetView(finalRow, allUsers, overrides),
        });
      }

      // action === 'reject'
      await expirePendingPasswordResets(now);
      const found = await rest<PasswordResetRequestRow>(
        'password_reset_requests',
        `?id=eq.${encodeURIComponent(reqId)}&limit=1`
      );
      const resetReq = found[0];
      if (!resetReq) {
        return jsonResponse(req, 404, { error: 'Password reset request not found' });
      }
      if (resetReq.status !== 'pending') {
        return jsonResponse(req, 400, { error: `Request is already ${resetReq.status}.` });
      }
      const updatedRows = await rest<PasswordResetRequestRow>(
        'password_reset_requests',
        `?id=eq.${encodeURIComponent(reqId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: 'rejected',
            updated_at: now,
            resolved_at: now,
          }),
        }
      );
      const [allUsers, overrides] = await Promise.all([
        rest<StoredUserRow>('app_users', '?select=*'),
        restOptional<BuiltinAdminOverrideRow>('builtin_admin_overrides', '?select=*'),
      ]);
      const finalRow = updatedRows[0] ?? {
        ...resetReq,
        status: 'rejected' as const,
        updated_at: now,
        resolved_at: now,
      };
      return jsonResponse(req, 200, {
        ok: true,
        request: adminPasswordResetView(finalRow, allUsers, overrides),
      });
    }

    return jsonResponse(req, 404, { error: 'Not found' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    return jsonResponse(req, 500, { error: message });
  }
});
