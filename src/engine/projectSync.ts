import { SavedProjectRecord } from '../types/plc';
import { normalizeAccountKey, saveProjectsList } from './projectStorage';

export interface ProjectTombstone { id: string; deletedAt: number }
export interface SyncState { lastSyncAt: number; hashes: Record<string, string> }

const TOMBSTONE_PREFIX = 'vara_project_tombstones_v1:';
const SYNC_STATE_PREFIX = 'vara_project_sync_v1:';

export function hashProject(p: SavedProjectRecord): string {
  const s = JSON.stringify({ name: p.name, snapshot: p.snapshot });
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16);
}

export function loadTombstones(accountKey: string): ProjectTombstone[] {
  try {
    const raw = localStorage.getItem(TOMBSTONE_PREFIX + normalizeAccountKey(accountKey));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((t) => t && typeof t.id === 'string' && typeof t.deletedAt === 'number') : [];
  } catch { return []; }
}

export function recordTombstone(accountKey: string, projectId: string): void {
  const list = loadTombstones(accountKey).filter((t) => t.id !== projectId);
  list.push({ id: projectId, deletedAt: Date.now() });
  try { localStorage.setItem(TOMBSTONE_PREFIX + normalizeAccountKey(accountKey), JSON.stringify(list.slice(-200))); } catch { /* ignore */ }
}

function loadSyncState(accountKey: string): SyncState {
  try {
    const raw = localStorage.getItem(SYNC_STATE_PREFIX + normalizeAccountKey(accountKey));
    if (raw) { const p = JSON.parse(raw); if (p && typeof p.lastSyncAt === 'number' && p.hashes) return p; }
  } catch { /* ignore */ }
  return { lastSyncAt: 0, hashes: {} };
}

function saveSyncState(accountKey: string, state: SyncState): void {
  try { localStorage.setItem(SYNC_STATE_PREFIX + normalizeAccountKey(accountKey), JSON.stringify(state)); } catch { /* ignore */ }
}

/**
 * Safe merge: local projects are never dropped. Same id on both sides:
 * identical content keeps the newer timestamp; if both changed since the
 * last sync (hash differs from the synced hash on the local side and the
 * server copy is newer than the last sync), the server copy is kept as a
 * separate conflict copy so neither version is lost. Otherwise the newer
 * updatedAt wins. Tombstones newer than a project remove it.
 */
export function mergeProjects(
  local: SavedProjectRecord[],
  server: SavedProjectRecord[],
  tombstones: ProjectTombstone[],
  state: SyncState
): SavedProjectRecord[] {
  const byId = new Map<string, SavedProjectRecord>();
  for (const p of local) byId.set(p.id, p);
  for (const sp of server) {
    const lp = byId.get(sp.id);
    if (!lp) { byId.set(sp.id, sp); continue; }
    if (hashProject(lp) === hashProject(sp)) {
      byId.set(sp.id, lp.updatedAt >= sp.updatedAt ? lp : sp);
      continue;
    }
    const localChanged = state.hashes[sp.id] !== undefined && state.hashes[sp.id] !== hashProject(lp);
    const serverChanged = sp.updatedAt > state.lastSyncAt && state.hashes[sp.id] !== hashProject(sp);
    if (localChanged && serverChanged) {
      const copyId = `${sp.id}__conflict_${sp.updatedAt}`;
      if (!byId.has(copyId)) {
        byId.set(copyId, { ...sp, id: copyId, name: `${sp.name} (نسخه سرور)` });
      }
      continue;
    }
    byId.set(sp.id, lp.updatedAt >= sp.updatedAt ? lp : sp);
  }
  const tomb = new Map(tombstones.map((t) => [t.id, t.deletedAt]));
  return [...byId.values()]
    .filter((p) => !(tomb.has(p.id) && (tomb.get(p.id) as number) >= p.updatedAt))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function syncProjects(params: {
  accountKey: string;
  token: string;
  localProjects: SavedProjectRecord[];
  apiUrl: (path: string) => string;
}): Promise<SavedProjectRecord[] | null> {
  const { accountKey, token, localProjects, apiUrl } = params;
  if (!accountKey || !token || token.startsWith('local_') || token.startsWith('offline_')) return null;
  const tombstones = loadTombstones(accountKey);
  const state = loadSyncState(accountKey);
  try {
    const res = await fetch(apiUrl('/api/projects/sync'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ projects: localProjects, tombstones }),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data || !Array.isArray(data.projects)) return null;
    const merged = mergeProjects(localProjects, data.projects, tombstones, state);
    saveProjectsList(accountKey, merged);
    const hashes: Record<string, string> = {};
    for (const p of merged) hashes[p.id] = hashProject(p);
    saveSyncState(accountKey, { lastSyncAt: Date.now(), hashes });
    return merged;
  } catch {
    return null; // offline: local projects stay untouched
  }
}
