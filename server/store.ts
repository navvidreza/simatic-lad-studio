/// <reference types="node" />
// Storage layer for the free-hosting auth/admin API.
//
// Two backends, one interface:
//  - FileStore (default): a single JSON file, data/accounts.json.
//    Works with zero setup and is what local testing uses.
//  - SupabaseStore (REQUIRED for production): Supabase Postgres tables
//    (app_users, app_sessions, builtin_admin_overrides, profile_change_requests)
//    via the PostgREST API.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface StoredUser {
  id: string;
  fullName: string;
  gmail: string;
  /** Login name for signed-up users. */
  username: string;
  salt: string;
  hashHex: string;
  isVip: boolean;
  vipRequested: boolean;
  vipRequestedAt?: number | null;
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

export interface BuiltinAdminOverride {
  /** Stable internal identity key: 'navid' | 'matin' */
  builtinKey: 'navid' | 'matin';
  username: string;
  gmail: string | null;
  salt: string | null;
  hashHex: string | null;
  updatedAt: number;
}

export type ProfileChangeRequestStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'withdrawn';

export interface StoredProfileChangeRequest {
  id: string;
  requesterType: 'user' | 'builtin_admin';
  requesterId: string;
  currentUsername: string;
  currentGmail: string | null;
  requestedUsername: string | null;
  requestedGmail: string | null;
  status: ProfileChangeRequestStatus;
  rejectionReason: string | null;
  createdAt: number;
  decidedAt: number | null;
  decidedBy: string | null;
}

export type PasswordResetRequestStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'done';

export interface StoredPasswordResetRequest {
  id: string;
  identifier: string;
  matchedUserId: string | null;
  matchedBuiltinKey: 'navid' | 'matin' | null;
  ipHash: string | null;
  status: PasswordResetRequestStatus;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  resolvedAt: number | null;
}

export interface StoreData {
  users: StoredUser[];
  sessions: StoredSession[];
  builtinAdminOverrides: BuiltinAdminOverride[];
  profileChangeRequests: StoredProfileChangeRequest[];
  passwordResetRequests: StoredPasswordResetRequest[];
}

export interface Store {
  load(): Promise<StoreData>;
  save(data: StoreData): Promise<void>;
  readonly kind: string;
}

function emptyData(): StoreData {
  return {
    users: [],
    sessions: [],
    builtinAdminOverrides: [],
    profileChangeRequests: [],
    passwordResetRequests: [],
  };
}

function normalise(data: unknown): StoreData {
  const base = emptyData();
  if (!data || typeof data !== 'object') return base;
  const d = data as Partial<StoreData>;
  if (Array.isArray(d.users)) base.users = d.users;
  if (Array.isArray(d.sessions)) base.sessions = d.sessions;
  if (Array.isArray(d.builtinAdminOverrides)) {
    base.builtinAdminOverrides = d.builtinAdminOverrides;
  }
  if (Array.isArray(d.profileChangeRequests)) {
    base.profileChangeRequests = d.profileChangeRequests;
  }
  if (Array.isArray(d.passwordResetRequests)) {
    base.passwordResetRequests = d.passwordResetRequests;
  }
  return base;
}

// ---------------------------------------------------------------- file store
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
interface SupabaseRow {
  [key: string]: unknown;
}

function userToRow(u: StoredUser, includeVipRequestedAt = true): SupabaseRow {
  const row: SupabaseRow = {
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
  if (includeVipRequestedAt && u.vipRequestedAt != null) {
    row.vip_requested_at = u.vipRequestedAt;
  }
  return row;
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
    vipRequestedAt: r.vip_requested_at == null ? null : Number(r.vip_requested_at),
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

function overrideToRow(o: BuiltinAdminOverride): SupabaseRow {
  return {
    builtin_key: o.builtinKey,
    username: o.username,
    gmail: o.gmail,
    salt: o.salt,
    hash_hex: o.hashHex,
    updated_at: o.updatedAt,
  };
}

function rowToOverride(r: SupabaseRow): BuiltinAdminOverride {
  const key = String(r.builtin_key ?? '') === 'matin' ? 'matin' : 'navid';
  return {
    builtinKey: key,
    username: String(r.username ?? key),
    gmail: r.gmail == null ? null : String(r.gmail),
    salt: r.salt == null ? null : String(r.salt),
    hashHex: r.hash_hex == null ? null : String(r.hash_hex),
    updatedAt: Number(r.updated_at ?? 0),
  };
}

function requestToRow(reqRow: StoredProfileChangeRequest): SupabaseRow {
  return {
    id: reqRow.id,
    requester_type: reqRow.requesterType,
    requester_id: reqRow.requesterId,
    current_username: reqRow.currentUsername,
    current_gmail: reqRow.currentGmail,
    requested_username: reqRow.requestedUsername,
    requested_gmail: reqRow.requestedGmail,
    status: reqRow.status,
    rejection_reason: reqRow.rejectionReason,
    created_at: reqRow.createdAt,
    decided_at: reqRow.decidedAt,
    decided_by: reqRow.decidedBy,
  };
}

function rowToRequest(r: SupabaseRow): StoredProfileChangeRequest {
  return {
    id: String(r.id),
    requesterType:
      String(r.requester_type ?? '') === 'builtin_admin' ? 'builtin_admin' : 'user',
    requesterId: String(r.requester_id ?? ''),
    currentUsername: String(r.current_username ?? ''),
    currentGmail: r.current_gmail == null ? null : String(r.current_gmail),
    requestedUsername:
      r.requested_username == null ? null : String(r.requested_username),
    requestedGmail: r.requested_gmail == null ? null : String(r.requested_gmail),
    status: (r.status as ProfileChangeRequestStatus) || 'pending',
    rejectionReason: r.rejection_reason == null ? null : String(r.rejection_reason),
    createdAt: Number(r.created_at ?? 0),
    decidedAt: r.decided_at == null ? null : Number(r.decided_at),
    decidedBy: r.decided_by == null ? null : String(r.decided_by),
  };
}

function passwordResetToRow(r: StoredPasswordResetRequest): SupabaseRow {
  return {
    id: r.id,
    identifier: r.identifier,
    matched_user_id: r.matchedUserId,
    matched_builtin_key: r.matchedBuiltinKey,
    ip_hash: r.ipHash,
    status: r.status,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
    expires_at: r.expiresAt,
    resolved_at: r.resolvedAt,
  };
}

function rowToPasswordReset(r: SupabaseRow): StoredPasswordResetRequest {
  const bk = r.matched_builtin_key == null ? null : String(r.matched_builtin_key);
  return {
    id: String(r.id),
    identifier: String(r.identifier ?? ''),
    matchedUserId: r.matched_user_id == null ? null : String(r.matched_user_id),
    matchedBuiltinKey: bk === 'navid' || bk === 'matin' ? bk : null,
    ipHash: r.ip_hash == null ? null : String(r.ip_hash),
    status: (r.status as PasswordResetRequestStatus) || 'pending',
    createdAt: Number(r.created_at ?? 0),
    updatedAt: Number(r.updated_at ?? 0),
    expiresAt: Number(r.expires_at ?? 0),
    resolvedAt: r.resolved_at == null ? null : Number(r.resolved_at),
  };
}

function isMissingTableError(err: unknown, table: string): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes(table) &&
    (msg.includes('404') || msg.includes('PGRST205') || msg.includes('does not exist'))
  );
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

  private async safeRestOptional(
    table: string,
    query: string
  ): Promise<SupabaseRow[]> {
    try {
      return await this.rest(table, query);
    } catch (err) {
      if (isMissingTableError(err, table)) return [];
      throw err;
    }
  }

  async load(): Promise<StoreData> {
    const [users, sessions, overrides, requests, resetRequests] = await Promise.all([
      this.rest('app_users', '?select=*&order=created_at.asc'),
      this.rest('app_sessions', '?select=*'),
      this.safeRestOptional('builtin_admin_overrides', '?select=*'),
      this.safeRestOptional('profile_change_requests', '?select=*&order=created_at.desc'),
      this.safeRestOptional('password_reset_requests', '?select=*&order=created_at.desc'),
    ]);
    return {
      users: users.map(rowToUser),
      sessions: sessions.map(rowToSession),
      builtinAdminOverrides: overrides.map(rowToOverride),
      profileChangeRequests: requests.map(rowToRequest),
      passwordResetRequests: resetRequests.map(rowToPasswordReset),
    };
  }

  async save(data: StoreData): Promise<void> {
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
      try {
        await this.rest('app_users', '?on_conflict=id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify(userToRow(u, true)),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('vip_requested_at')) {
          await this.rest('app_users', '?on_conflict=id', {
            method: 'POST',
            headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
            body: JSON.stringify(userToRow(u, false)),
          });
        } else {
          throw err;
        }
      }
    }
    for (const s of data.sessions) {
      await this.rest('app_sessions', '?on_conflict=token_hash', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(sessionToRow(s)),
      });
    }
    for (const o of data.builtinAdminOverrides) {
      await this.rest('builtin_admin_overrides', '?on_conflict=builtin_key', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(overrideToRow(o)),
      });
    }
    for (const r of data.profileChangeRequests) {
      await this.rest('profile_change_requests', '?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(requestToRow(r)),
      });
    }
    for (const r of data.passwordResetRequests) {
      await this.rest('password_reset_requests', '?on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(passwordResetToRow(r)),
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
