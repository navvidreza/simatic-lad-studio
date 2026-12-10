// Storage layer for the free-hosting auth/admin API.
//
// Two backends, one interface:
//  - FileStore (default): a single JSON file, data/accounts.json.
//    Works with zero setup and is what local testing uses. On serverless
//    (Netlify, no persistent disk) this file is NOT durable — it
//    lives in the OS temp dir and can vanish at any time. Local dev
//    only; production MUST use Supabase below.
//  - SupabaseStore (REQUIRED for production): the same data in two
//    Supabase Postgres tables (app_users, app_sessions) via the PostgREST
//    API. Free Supabase tier, durable across restarts. Activated only
//    when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set; see
//    supabase/schema.sql. No Supabase account exists yet — Navid (or the
//    parent agent) must create the free project and paste the keys into
//    the Netlify project env vars. Until then the file store is used.
//
// Render is NOT used: Render demands a credit card on file for identity
// verification even for the free plan, and Navid has no international
// card (blocked 2026-12-10). Vercel is NOT used either: its login SMS
// verification does not accept Iranian phone numbers (blocked
// 2026-12-10). The host is Netlify (free, no card, no phone check).
// Render's own free Postgres is deliberately NOT used either: its free
// database expires after 30 days, which would silently delete the
// authorised-users list.

export interface StoredUser {
  id: string;
  fullName: string;
  gmail: string;
  /** Login name for built-in-style accounts; for sign-ups this is the gmail. */
  username: string;
  salt: string;
  hashHex: string;
  isVip: boolean;
  vipRequested: boolean;
  status: 'pending' | 'approved' | 'suspended' | 'rejected';
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface StoredSession {
  /** sha256 hex of the raw bearer token (the raw token is never stored). */
  tokenHash: string;
  username: string;
  accountKey: string;
  isVip: boolean;
  createdAt: number;
  expiresAt: number;
}

export interface StoreData {
  users: StoredUser[];
  sessions: StoredSession[];
}

export interface Store {
  load(): Promise<StoreData>;
  save(data: StoreData): Promise<void>;
  readonly kind: string;
}

function emptyData(): StoreData {
  return { users: [], sessions: [] };
}

function normalise(data: unknown): StoreData {
  const base = emptyData();
  if (!data || typeof data !== 'object') return base;
  const d = data as Partial<StoreData>;
  if (Array.isArray(d.users)) base.users = d.users;
  if (Array.isArray(d.sessions)) base.sessions = d.sessions;
  return base;
}

// ---------------------------------------------------------------- file store
// LOCAL DEV ONLY. On serverless (Netlify/Vercel) there is no persistent
// disk, so the file store is NOT durable there — Supabase is required in
// production (see createStore below). On serverless the file is kept under
// the OS temp dir so the API at least starts without crashing if
// Supabase is not configured yet; data in it can vanish at any time.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export class FileStore implements Store {
  readonly kind = 'file';
  private filePath: string;

  constructor(filePath?: string) {
    this.filePath =
      filePath ??
      (isServerless()
        ? path.join(os.tmpdir(), 'simatic-lad-studio', 'accounts.json')
        : path.resolve(process.cwd(), 'data', 'accounts.json'));
  }

  async load(): Promise<StoreData> {
    try {
      const raw = await fs.promises.readFile(this.filePath, 'utf8');
      return normalise(JSON.parse(raw));
    } catch {
      return emptyData();
    }
  }

  async save(data: StoreData): Promise<void> {
    await fs.promises.mkdir(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await fs.promises.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.promises.rename(tmp, this.filePath);
  }
}

// ------------------------------------------------------------ supabase store
// Uses Supabase PostgREST directly (plain fetch, no extra dependency).
// Tables (see supabase/schema.sql):
//   app_users(id text PK, full_name, gmail, username, salt, hash_hex,
//             is_vip bool, vip_requested bool, status text,
//             expires_at bigint|null, created_at bigint, updated_at bigint)
//   app_sessions(token_hash text PK, username, account_key, is_vip bool,
//                created_at bigint, expires_at bigint)

interface SupabaseRow {
  [key: string]: unknown;
}

function userToRow(u: StoredUser): SupabaseRow {
  return {
    id: u.id,
    full_name: u.fullName,
    gmail: u.gmail,
    username: u.username,
    salt: u.salt,
    hash_hex: u.hashHex,
    is_vip: u.isVip,
    vip_requested: u.vipRequested,
    status: u.status,
    expires_at: u.expiresAt,
    created_at: u.createdAt,
    updated_at: u.updatedAt,
  };
}

function rowToUser(r: SupabaseRow): StoredUser {
  return {
    id: String(r.id),
    fullName: String(r.full_name ?? ''),
    gmail: String(r.gmail ?? ''),
    username: String(r.username ?? r.gmail ?? ''),
    salt: String(r.salt ?? ''),
    hashHex: String(r.hash_hex ?? ''),
    isVip: Boolean(r.is_vip),
    vipRequested: Boolean(r.vip_requested),
    status: (r.status as StoredUser['status']) || 'pending',
    expiresAt: r.expires_at == null ? null : Number(r.expires_at),
    createdAt: Number(r.created_at ?? 0),
    updatedAt: Number(r.updated_at ?? 0),
  };
}

function sessionToRow(s: StoredSession): SupabaseRow {
  return {
    token_hash: s.tokenHash,
    username: s.username,
    account_key: s.accountKey,
    is_vip: s.isVip,
    created_at: s.createdAt,
    expires_at: s.expiresAt,
  };
}

function rowToSession(r: SupabaseRow): StoredSession {
  return {
    tokenHash: String(r.token_hash),
    username: String(r.username ?? ''),
    accountKey: String(r.account_key ?? ''),
    isVip: Boolean(r.is_vip),
    createdAt: Number(r.created_at ?? 0),
    expiresAt: Number(r.expires_at ?? 0),
  };
}

export class SupabaseStore implements Store {
  readonly kind = 'supabase';
  private baseUrl: string;
  private serviceKey: string;

  constructor(url: string, serviceKey: string) {
    this.baseUrl = url.replace(/\/$/, '');
    this.serviceKey = serviceKey;
  }

  private async rest(
    table: string,
    query: string,
    init?: RequestInit
  ): Promise<SupabaseRow[]> {
    const res = await fetch(`${this.baseUrl}/rest/v1/${table}${query}`, {
      ...init,
      headers: {
        apikey: this.serviceKey,
        Authorization: `Bearer ${this.serviceKey}`,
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
    if (!text) return [];
    return JSON.parse(text) as SupabaseRow[];
  }

  async load(): Promise<StoreData> {
    const [users, sessions] = await Promise.all([
      this.rest('app_users', '?select=*&order=created_at.asc'),
      this.rest('app_sessions', '?select=*'),
    ]);
    return { users: users.map(rowToUser), sessions: sessions.map(rowToSession) };
  }

  async save(data: StoreData): Promise<void> {
    // Replace strategy: delete all rows, then re-insert. The user list
    // is tiny (tens of accounts), so this is simple and correct.
    // Sessions are only deleted when they are gone from the new data.
    const current = await this.load();
    const newUserIds = new Set(data.users.map((u) => u.id));
    const newSessionHashes = new Set(data.sessions.map((s) => s.tokenHash));
    for (const u of current.users) {
      if (!newUserIds.has(u.id)) {
        await this.rest('app_users', `?id=eq.${encodeURIComponent(u.id)}`, {
          method: 'DELETE',
        });
      }
    }
    for (const s of current.sessions) {
      if (!newSessionHashes.has(s.tokenHash)) {
        await this.rest(
          'app_sessions',
          `?token_hash=eq.${encodeURIComponent(s.tokenHash)}`,
          { method: 'DELETE' }
        );
      }
    }
    for (const u of data.users) {
      await this.rest('app_users', '?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(userToRow(u)),
      });
    }
    for (const s of data.sessions) {
      await this.rest('app_sessions', '?on_conflict=token_hash', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(sessionToRow(s)),
      });
    }
  }
}

export function createStore(): Store {
  const url = process.env.SUPABASE_URL ?? '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (url && key) return new SupabaseStore(url, key);
  if (url || key) {
    console.warn(
      'Supabase is only half-configured (need both SUPABASE_URL and ' +
        'SUPABASE_SERVICE_ROLE_KEY); falling back to the file store.'
    );
  }
  if (isServerless()) {
    console.warn(
      'WARNING: running on serverless without Supabase — the file store ' +
        'is NOT durable on serverless (data can vanish at any time). ' +
        'Set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY before inviting users.'
    );
  }
  return new FileStore();
}

/** True when running inside a serverless function (Netlify/Vercel). */
function isServerless(): boolean {
  return Boolean(
    process.env.NETLIFY || process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
  );
}
