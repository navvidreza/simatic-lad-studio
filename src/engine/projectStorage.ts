import { PRESET_PROGRAMS } from '../data/presets';
import {
  AuthSession,
  LocalAccountRecord,
  PendingSignupRecord,
  ProjectSnapshot,
  SavedProjectRecord,
  VipAccessStatus,
  VipTrialRecord,
} from '../types/plc';
import { genId, migrateNetworks } from './plcEngine';

const LEGACY_STORAGE_KEY = 'simatic_lad_studio_mobile_v1';
const LEGACY_PROJECTS_KEY = 'simatic_lad_projects_v1';
const PROJECTS_STORAGE_PREFIX = 'simatic_lad_projects_v1:';
const PENDING_SIGNUP_KEY = 'vara_pending_signup_v1';
const LOCAL_ACCOUNTS_KEY = 'vara_local_accounts_v1';
const AUTH_SESSION_KEY = 'vara_auth_session_v1';
const VIP_TRIAL_PREFIX = 'vara_vip_trial_v1:';

export const FREE_PROJECT_LIMIT = 3;
export const TRIAL_DURATION_DAYS = 7;
export const TRIAL_DURATION_MS = TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000;

export function normalizeAccountKey(accountKey: string): string {
  return String(accountKey || '').trim().toLowerCase();
}

export function getProjectsStorageKey(accountKey: string): string {
  return `${PROJECTS_STORAGE_PREFIX}${normalizeAccountKey(accountKey)}`;
}

export function getProjectsBackupKey(accountKey: string): string {
  return `${getProjectsStorageKey(accountKey)}:backup`;
}

export const STORAGE_ERROR_EVENT = 'simatic-storage-error';

function reportStorageError(): void {
  try {
    window.dispatchEvent(new CustomEvent(STORAGE_ERROR_EVENT));
  } catch {
    // Non-browser environment: nothing to notify.
  }
}

// Quarantine unreadable raw data under a separate key so it is never lost,
// even if no valid backup exists to restore from.
function quarantineCorruptProjects(accountKey: string, raw: string): void {
  try {
    const quarantineKey = `${getProjectsStorageKey(accountKey)}:corrupt:${Date.now()}`;
    if (localStorage.getItem(quarantineKey) === null) {
      localStorage.setItem(quarantineKey, raw);
    }
  } catch {
    // Quarantine is best-effort; the main key is still left untouched.
  }
}

function tryParseProjects(raw: string | null): SavedProjectRecord[] | null {
  if (raw === null) return null;
  try {
    return sanitizeProjectsList(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function buildStarterSnapshot(): ProjectSnapshot {
  const starter = PRESET_PROGRAMS[0];
  return {
    networks: migrateNetworks(structuredClone(starter.networks)),
    symbols: { ...starter.symbols },
    words: starter.words ? { ...starter.words } : undefined,
  };
}

export function createEmptySnapshot(): ProjectSnapshot {
  return {
    networks: [],
    symbols: {},
  };
}

function deriveProjectNameFromSnapshot(snapshot: ProjectSnapshot): string {
  const firstTitle = snapshot.networks[0]?.title?.trim();
  if (!firstTitle || firstTitle === 'Motor Start / Stop Seal-In Latch') {
    return 'Main Motor Starter';
  }
  return firstTitle;
}

function sanitizeProjectsList(parsed: unknown): SavedProjectRecord[] | null {
  if (!Array.isArray(parsed)) return null;
  return parsed
    .filter(
      (item): item is SavedProjectRecord =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        Boolean(item.snapshot) &&
        Array.isArray(item.snapshot.networks)
    )
    .map((item) => ({
      ...item,
      snapshot: {
        // Explicit fields only: unknown legacy fields in stored data are dropped.
        networks: migrateNetworks(item.snapshot.networks),
        symbols: item.snapshot.symbols || {},
        words: item.snapshot.words,
        customIO: item.snapshot.customIO,
      },
    }));
}

function clearLegacyGlobalProjectKeys(): void {
  try {
    localStorage.removeItem(LEGACY_PROJECTS_KEY);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Ignore storage cleanup issues
  }
}

export function loadSavedProjects(accountKey: string): SavedProjectRecord[] {
  const normalizedKey = normalizeAccountKey(accountKey);
  if (!normalizedKey) return [];

  const storageKey = getProjectsStorageKey(normalizedKey);

  let existingRaw: string | null = null;
  try {
    existingRaw = localStorage.getItem(storageKey);
  } catch {
    existingRaw = null;
  }
  if (existingRaw !== null) {
    const sanitized = tryParseProjects(existingRaw);
    if (sanitized !== null) {
      return sanitized;
    }
    // Corrupt data must never be overwritten with defaults or an empty list:
    // quarantine the raw bytes and restore the last known-good backup.
    quarantineCorruptProjects(normalizedKey, existingRaw);
    let backupRaw: string | null = null;
    try {
      backupRaw = localStorage.getItem(getProjectsBackupKey(normalizedKey));
    } catch {
      backupRaw = null;
    }
    const restored = tryParseProjects(backupRaw);
    if (restored !== null) {
      try {
        localStorage.setItem(storageKey, backupRaw as string);
      } catch {
        reportStorageError();
      }
      return restored;
    }
    // No usable backup: keep the corrupt key untouched for manual recovery.
    return [];
  }

  // Only navid owns the default 'Main Motor Starter' project and any legacy pre-isolation data.
  if (normalizedKey === 'navid') {
    try {
      const legacyListRaw = localStorage.getItem(LEGACY_PROJECTS_KEY);
      if (legacyListRaw !== null) {
        const migratedList = sanitizeProjectsList(JSON.parse(legacyListRaw));
        if (migratedList !== null) {
          saveProjectsList(normalizedKey, migratedList);
          clearLegacyGlobalProjectKeys();
          return migratedList;
        }
      }
    } catch {
      // Ignore legacy projects list parse issues
    }

    try {
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw) as ProjectSnapshot;
        if (legacy && Array.isArray(legacy.networks) && legacy.networks.length > 0) {
          const migrated: SavedProjectRecord = {
            id: 'proj_main_starter',
            name: deriveProjectNameFromSnapshot(legacy),
            updatedAt: Date.now(),
            snapshot: {
              networks: migrateNetworks(legacy.networks),
              symbols: legacy.symbols || {},
              words: legacy.words,
              customIO: Array.isArray(legacy.customIO) ? legacy.customIO : undefined,
            },
          };
          saveProjectsList(normalizedKey, [migrated]);
          clearLegacyGlobalProjectKeys();
          return [migrated];
        }
      }
    } catch {
      // Ignore legacy parse issues
    }

    const defaultProject: SavedProjectRecord = {
      id: 'proj_main_starter',
      name: 'Main Motor Starter',
      updatedAt: Date.now(),
      snapshot: buildStarterSnapshot(),
    };
    saveProjectsList(normalizedKey, [defaultProject]);
    clearLegacyGlobalProjectKeys();
    return [defaultProject];
  }

  // All other accounts (e.g. matin or newly signed-up accounts) start with an empty projects list.
  saveProjectsList(normalizedKey, []);
  return [];
}

export function saveProjectsList(
  accountKey: string,
  projects: SavedProjectRecord[]
): boolean {
  const normalizedKey = normalizeAccountKey(accountKey);
  if (!normalizedKey) return false;
  const storageKey = getProjectsStorageKey(normalizedKey);
  try {
    // Keep the previous known-good value as a local backup before overwriting.
    const previousRaw = localStorage.getItem(storageKey);
    if (previousRaw !== null && tryParseProjects(previousRaw) !== null) {
      try {
        localStorage.setItem(getProjectsBackupKey(normalizedKey), previousRaw);
      } catch {
        // Backup is best-effort; the main save below still proceeds.
      }
    }
    localStorage.setItem(storageKey, JSON.stringify(projects));
    return true;
  } catch {
    // Quota or storage failure must surface to the user, never fail silently.
    reportStorageError();
    return false;
  }
}

export function createNewSavedProject(
  accountKey: string,
  existing: SavedProjectRecord[],
  projectName: string
): {
  project: SavedProjectRecord;
  projects: SavedProjectRecord[];
} {
  const cleanName = projectName.trim() || 'Untitled Project';
  const project: SavedProjectRecord = {
    id: genId('proj'),
    name: cleanName,
    updatedAt: Date.now(),
    snapshot: createEmptySnapshot(),
  };
  const projects = [project, ...existing];
  saveProjectsList(accountKey, projects);
  return { project, projects };
}

export function createNewProjectFromSnapshot(
  accountKey: string,
  existing: SavedProjectRecord[],
  projectName: string,
  snapshot: ProjectSnapshot
): {
  project: SavedProjectRecord;
  projects: SavedProjectRecord[];
} {
  const cleanName = projectName.trim() || 'Template Project';
  const project: SavedProjectRecord = {
    id: genId('proj'),
    name: cleanName,
    updatedAt: Date.now(),
    snapshot: {
      networks: migrateNetworks(structuredClone(snapshot.networks)),
      symbols: { ...(snapshot.symbols || {}) },
      words: snapshot.words ? { ...snapshot.words } : undefined,
      customIO: snapshot.customIO ? [...snapshot.customIO] : undefined,
    },
  };
  const projects = [project, ...existing];
  saveProjectsList(accountKey, projects);
  return { project, projects };
}

export function deleteSavedProject(
  accountKey: string,
  existing: SavedProjectRecord[],
  projectId: string
): SavedProjectRecord[] {
  const next = existing.filter((p) => p.id !== projectId);
  saveProjectsList(accountKey, next);
  return next;
}

export function updateSavedProjectSnapshot(
  accountKey: string,
  projects: SavedProjectRecord[],
  projectId: string,
  snapshot: ProjectSnapshot
): SavedProjectRecord[] {
  const next = projects.map((p) =>
    p.id === projectId
      ? {
          ...p,
          updatedAt: Date.now(),
          snapshot,
        }
      : p
  );
  saveProjectsList(accountKey, next);
  return next;
}

export function renameSavedProject(
  accountKey: string,
  projects: SavedProjectRecord[],
  projectId: string,
  name: string
): SavedProjectRecord[] {
  const trimmed = name.trim();
  if (!trimmed) return projects;
  const next = projects.map((p) =>
    p.id === projectId ? { ...p, name: trimmed, updatedAt: Date.now() } : p
  );
  saveProjectsList(accountKey, next);
  return next;
}

export function savePendingSignup(record: PendingSignupRecord): void {
  try {
    localStorage.setItem(PENDING_SIGNUP_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage issues
  }
}

export function loadPendingSignup(): PendingSignupRecord | null {
  try {
    const raw = localStorage.getItem(PENDING_SIGNUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingSignupRecord;
    if (parsed && typeof parsed.gmail === 'string' && typeof parsed.fullName === 'string') {
      return {
        ...parsed,
        // Security: privileges in localStorage are user-editable and never trusted.
        // VIP/admin are restored only from the server /api/auth/me response.
        isVip: false,
      };
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

export function clearPendingSignup(): void {
  try {
    localStorage.removeItem(PENDING_SIGNUP_KEY);
  } catch {
    // Ignore storage errors
  }
}

function sha256Hex(input: string): string {
  const utf8 = unescape(encodeURIComponent(input));
  const bytes: number[] = [];
  for (let i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i));

  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hiLen = Math.floor(bitLen / 0x100000000);
  const loLen = bitLen >>> 0;
  for (let i = 3; i >= 0; i--) bytes.push((hiLen >>> (i * 8)) & 0xff);
  for (let i = 3; i >= 0; i--) bytes.push((loLen >>> (i * 8)) & 0xff);

  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  const w = new Array<number>(64);

  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] =
        (bytes[offset + i * 4] << 24) |
        (bytes[offset + i * 4 + 1] << 16) |
        (bytes[offset + i * 4 + 2] << 8) |
        bytes[offset + i * 4 + 3];
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }
    H[0] = (H[0] + a) | 0;
    H[1] = (H[1] + b) | 0;
    H[2] = (H[2] + c) | 0;
    H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0;
    H[5] = (H[5] + f) | 0;
    H[6] = (H[6] + g) | 0;
    H[7] = (H[7] + h) | 0;
  }
  return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

function generateSaltHex(): string {
  const buf = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < buf.length; i++) {
      buf[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function loadLocalAccounts(): LocalAccountRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LocalAccountRecord =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.gmail === 'string' &&
          typeof item.saltHex === 'string' &&
          typeof item.hashHex === 'string'
      )
      .map((item) => ({
        ...item,
        isVip: Boolean(item.isVip),
      }));
  } catch {
    return [];
  }
}

export function registerLocalAccount(params: {
  fullName: string;
  gmail: string;
  password: string;
  isVip: boolean;
}): LocalAccountRecord {
  const normalizedGmail = params.gmail.trim().toLowerCase();
  const cleanName = params.fullName.trim();
  const saltHex = generateSaltHex();
  const hashHex = sha256Hex(`${saltHex}:${params.password}`);
  const now = Date.now();

  const record: LocalAccountRecord = {
    id: genId('acct'),
    fullName: cleanName,
    gmail: normalizedGmail,
    saltHex,
    hashHex,
    isVip: Boolean(params.isVip),
    status: 'pending_verification',
    createdAt: now,
  };

  const existing = loadLocalAccounts().filter((a) => a.gmail !== normalizedGmail);
  const next = [record, ...existing];
  try {
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }

  savePendingSignup({
    fullName: cleanName,
    gmail: normalizedGmail,
    isVip: Boolean(params.isVip),
    status: 'pending_verification',
    createdAt: now,
  });

  return record;
}

export function verifyLocalAccountLogin(
  identifier: string,
  password: string
): LocalAccountRecord | null {
  const normalized = identifier.trim().toLowerCase();
  if (!normalized || !password) return null;
  // Never shadow built-in server operator accounts
  if (normalized === 'navid' || normalized === 'matin') return null;

  const accounts = loadLocalAccounts();
  const match = accounts.find((a) => a.gmail === normalized);
  if (!match) return null;

  const expected = sha256Hex(`${match.saltHex}:${password}`);
  if (expected !== match.hashHex) return null;
  return match;
}

function sanitizeProfileChangeRequest(
  raw: unknown
): AuthSession['profileChangeRequest'] {
  if (raw === null) return null;
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.id !== 'string' ||
    typeof r.currentUsername !== 'string' ||
    typeof r.status !== 'string' ||
    !['pending', 'approved', 'rejected', 'withdrawn'].includes(r.status) ||
    typeof r.createdAt !== 'number'
  ) {
    return undefined;
  }
  return {
    id: r.id,
    requestedUsername: typeof r.requestedUsername === 'string' ? r.requestedUsername : null,
    requestedGmail: typeof r.requestedGmail === 'string' ? r.requestedGmail : null,
    currentUsername: r.currentUsername,
    currentGmail: typeof r.currentGmail === 'string' ? r.currentGmail : null,
    status: r.status as NonNullable<AuthSession['profileChangeRequest']>['status'],
    rejectionReason: typeof r.rejectionReason === 'string' ? r.rejectionReason : null,
    createdAt: r.createdAt,
    decidedAt: typeof r.decidedAt === 'number' ? r.decidedAt : null,
  };
}

export function saveAuthSession(session: AuthSession): void {
  try {
    const payload: AuthSession = {
      username: session.username,
      accountKey: normalizeAccountKey(session.accountKey),
      token: session.token,
      isVip: Boolean(session.isVip),
      ...(typeof session.fullName === 'string' ? { fullName: session.fullName } : {}),
      ...(session.gmail !== undefined ? { gmail: session.gmail } : {}),
      ...(typeof session.vipRequested === 'boolean'
        ? { vipRequested: session.vipRequested }
        : {}),
      ...(session.vipRequestedAt !== undefined
        ? { vipRequestedAt: session.vipRequestedAt }
        : {}),
      ...(typeof session.status === 'string' ? { status: session.status } : {}),
      ...(session.expiresAt !== undefined ? { expiresAt: session.expiresAt } : {}),
      ...(typeof session.isBuiltinAdmin === 'boolean'
        ? { isBuiltinAdmin: session.isBuiltinAdmin }
        : {}),
      ...(session.profileChangeRequest !== undefined
        ? { profileChangeRequest: session.profileChangeRequest }
        : {}),
    };
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadAuthSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession> | null;
    if (
      parsed &&
      typeof parsed.username === 'string' &&
      parsed.username.trim().length > 0 &&
      typeof parsed.accountKey === 'string' &&
      normalizeAccountKey(parsed.accountKey).length > 0 &&
      typeof parsed.token === 'string' &&
      parsed.token.trim().length > 0
    ) {
      const sanitizedReq = sanitizeProfileChangeRequest(parsed.profileChangeRequest);
      return {
        username: parsed.username,
        accountKey: normalizeAccountKey(parsed.accountKey),
        token: parsed.token,
        // Security: privileges in localStorage are user-editable and never trusted.
        // VIP/admin are restored only from the server /api/auth/me response.
        isVip: false,
        ...(typeof parsed.fullName === 'string' ? { fullName: parsed.fullName } : {}),
        ...(parsed.gmail === null || typeof parsed.gmail === 'string'
          ? { gmail: parsed.gmail }
          : {}),
        ...(typeof parsed.vipRequested === 'boolean'
          ? { vipRequested: parsed.vipRequested }
          : {}),
        ...(parsed.vipRequestedAt === null || typeof parsed.vipRequestedAt === 'number'
          ? { vipRequestedAt: parsed.vipRequestedAt }
          : {}),
        ...(parsed.expiresAt === null || typeof parsed.expiresAt === 'number'
          ? { expiresAt: parsed.expiresAt }
          : {}),
        ...(sanitizedReq !== undefined ? { profileChangeRequest: sanitizedReq } : {}),
      };
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

export function clearAuthSession(): void {
  try {
    localStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function migrateAccountStorageKey(oldAccountKey: string, newAccountKey: string): void {
  const oldKey = normalizeAccountKey(oldAccountKey);
  const newKey = normalizeAccountKey(newAccountKey);
  if (!oldKey || !newKey || oldKey === newKey) return;

  try {
    const oldProjKey = getProjectsStorageKey(oldKey);
    const newProjKey = getProjectsStorageKey(newKey);
    const oldProjectsRaw = localStorage.getItem(oldProjKey);
    if (oldProjectsRaw !== null) {
      const newProjectsRaw = localStorage.getItem(newProjKey);
      if (newProjectsRaw === null) {
        localStorage.setItem(newProjKey, oldProjectsRaw);
        localStorage.removeItem(oldProjKey);
      } else {
        // Both keys exist: merge by project id (newer copy wins) instead of
        // deleting the old account's projects.
        const oldList = tryParseProjects(oldProjectsRaw);
        const newList = tryParseProjects(newProjectsRaw);
        if (oldList !== null && newList !== null) {
          const byId = new Map<string, SavedProjectRecord>();
          for (const project of [...oldList, ...newList]) {
            const existing = byId.get(project.id);
            if (!existing || (project.updatedAt || 0) >= (existing.updatedAt || 0)) {
              byId.set(project.id, project);
            }
          }
          const merged = [...byId.values()].sort(
            (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
          );
          if (saveProjectsList(newKey, merged)) {
            localStorage.removeItem(oldProjKey);
          }
        } else {
          // One side is unreadable: preserve the old raw data under the new
          // account's backup key and keep the old key for manual recovery.
          quarantineCorruptProjects(newKey, oldProjectsRaw);
          reportStorageError();
        }
      }
    }
  } catch {
    // Ignore storage migration issues
  }

  try {
    const oldTrialKey = getVipTrialStorageKey(oldKey);
    const newTrialKey = getVipTrialStorageKey(newKey);
    const oldTrialRaw = localStorage.getItem(oldTrialKey);
    if (oldTrialRaw !== null) {
      if (localStorage.getItem(newTrialKey) === null) {
        localStorage.setItem(newTrialKey, oldTrialRaw);
      }
      localStorage.removeItem(oldTrialKey);
    }
  } catch {
    // Ignore storage migration issues
  }
}

export function getVipTrialStorageKey(accountKey: string): string {
  return `${VIP_TRIAL_PREFIX}${normalizeAccountKey(accountKey)}`;
}

export function loadVipTrial(accountKey: string): VipTrialRecord | null {
  const normalizedKey = normalizeAccountKey(accountKey);
  if (!normalizedKey) return null;
  try {
    const raw = localStorage.getItem(getVipTrialStorageKey(normalizedKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VipTrialRecord> | null;
    if (
      parsed &&
      typeof parsed.startedAt === 'number' &&
      Number.isFinite(parsed.startedAt) &&
      typeof parsed.expiresAt === 'number' &&
      Number.isFinite(parsed.expiresAt)
    ) {
      return {
        startedAt: parsed.startedAt,
        expiresAt: parsed.expiresAt,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

/**
 * Caches the SERVER trial record locally for display/offline only.
 * The server (app_users.trial_started_at/trial_expires_at) is the only
 * authority: starting a trial goes through POST /api/trial/start and VIP
 * exports re-verify GET /api/entitlement, so editing this cache grants
 * nothing. Passing null clears a stale local-only trial once the server
 * has answered.
 */
export function cacheServerTrial(
  accountKey: string,
  trial: VipTrialRecord | null
): void {
  const normalizedKey = normalizeAccountKey(accountKey);
  if (!normalizedKey) return;
  try {
    if (trial) {
      localStorage.setItem(
        getVipTrialStorageKey(normalizedKey),
        JSON.stringify(trial)
      );
    } else {
      localStorage.removeItem(getVipTrialStorageKey(normalizedKey));
    }
  } catch {
    // Ignore storage quota issues
  }
}

export function startVipTrial(
  accountKey: string,
  now: number = Date.now()
): VipTrialRecord | null {
  const normalizedKey = normalizeAccountKey(accountKey);
  if (!normalizedKey) return null;
  const existing = loadVipTrial(normalizedKey);
  if (existing) {
    // Trial is strictly one-time per account and cannot be restarted.
    return existing;
  }
  const record: VipTrialRecord = {
    startedAt: now,
    expiresAt: now + TRIAL_DURATION_MS,
  };
  try {
    localStorage.setItem(getVipTrialStorageKey(normalizedKey), JSON.stringify(record));
  } catch {
    // Ignore storage quota issues
  }
  return record;
}

export function getVipAccessStatus(
  accountKey: string,
  accountIsVip: boolean,
  now: number = Date.now(),
  // When the server entitlement is known, pass its trial record (or null)
  // so display follows the server, not the local cache. Undefined = the
  // server has not answered yet; fall back to the display cache.
  serverTrial?: VipTrialRecord | null
): VipAccessStatus {
  const trial = serverTrial !== undefined ? serverTrial : loadVipTrial(accountKey);
  if (accountIsVip) {
    return {
      effectiveVip: true,
      source: 'permanent',
      trialUsed: Boolean(trial),
      trialActive: false,
      trialExpired: false,
      trialStartedAt: trial?.startedAt ?? null,
      trialExpiresAt: trial?.expiresAt ?? null,
      remainingDays: 0,
      remainingMs: 0,
    };
  }

  if (!trial) {
    return {
      effectiveVip: false,
      source: 'none',
      trialUsed: false,
      trialActive: false,
      trialExpired: false,
      trialStartedAt: null,
      trialExpiresAt: null,
      remainingDays: 0,
      remainingMs: 0,
    };
  }

  const remainingMs = Math.max(0, trial.expiresAt - now);
  const trialActive = remainingMs > 0;
  const remainingDays = trialActive
    ? Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)))
    : 0;

  return {
    effectiveVip: trialActive,
    source: trialActive ? 'trial' : 'none',
    trialUsed: true,
    trialActive,
    trialExpired: !trialActive,
    trialStartedAt: trial.startedAt,
    trialExpiresAt: trial.expiresAt,
    remainingDays,
    remainingMs,
  };
}
