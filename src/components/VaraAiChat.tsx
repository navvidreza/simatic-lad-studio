import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, CheckCircle2, CircuitBoard, Copy, History, Lock, MessageSquarePlus, RotateCcw, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import { classifyAiRequest, type AiCategory, type AiConstraints } from '../engine/aiConstraints';
import varaEmblem from '../assets/vara-emblem.png';

interface VaraAiChatProps {
  username: string;
  projectId: string;
  /** Permanent VIP/admin only; free + 1-day trial are refused here too. */
  canUseAi: boolean;
  onLocked?: () => void;
  onAiCircuit: (
    prompt: string,
    constraints?: AiConstraints,
    context?: any,
    requestId?: string,
  ) => Promise<{ ok: boolean; error?: string; circuit?: any; ir?: any; explanation?: string; scenario?: string; suggestions?: string[]; warnings?: string[]; ledgerUpdates?: Array<{ id: string; status: string }>; escalated?: boolean; answer?: string; brief?: string; ready?: boolean; kind?: string; provider?: string; requestHash?: string; remaining?: number | null; limit?: number | null; unlimited?: boolean }>;
  onAiFeedback?: (payload: any) => Promise<{ ok: boolean; verified?: boolean; suggestions?: string[] }>;
  /** Load a saved AI circuit version into the editor (no AI/quota). */
  onLoadCircuit: (circuit: any) => void;
  /** Result circuit is already committed to the editor by the parent;
      this just closes the sheet so the user sees it. */
  onOpenEditor: () => void;
}

type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text?: string;
  warnings?: string[];
  kind?: 'done' | 'revisionDone' | 'error' | 'notCircuit' | 'ambiguous' | 'answer';
  version?: number;
};
type DefectLedgerAttempt = { round: number; summary: string; result: string };
type DefectLedgerEntry = {
  id: string;
  text: string;
  expected: string;
  version: number;
  status: 'open' | 'applied' | 'repeated';
  repeatCount: number;
  targets: string[];
  attempts: DefectLedgerAttempt[];
};
type CircuitVersion = { projectId?: string; chatId?: string; id: string; version: number; createdAt: number; circuit: any; ir?: any; explanation?: string; provider?: string; requestHash?: string; feedback?: 'correct' | 'wrong' };
type PendingRequest = { projectId: string; chatId: string; mode: 'build' | 'discuss' | 'revision'; value: string; requestId: string; startedAt: number; history: ChatMessage[]; originalPrompt: string; brief?: string };
type StoredChat = {
  v: 1;
  chatId: string;
  projectId: string;
  messages: ChatMessage[];
  versions: CircuitVersion[];
  currentVersionId: string | null;
  originalPrompt: string;
  lastConstraints: AiConstraints | null;
  quota: { remaining: number | null; limit: number | null; unlimited?: boolean } | null;
  input: string;
  prompt: string;
  phase: Phase;
  forbidden: AiCategory[];
  ranges: Partial<Record<AiCategory, { min: string; max: string }>>;
  netMode: 'minimum' | 'any';
  netMax: string;
  style?: 'auto' | 'classic' | 'sfc';
  brief?: string;
  defectLedger?: DefectLedgerEntry[];
  ready?: boolean;
  showForm?: boolean;
  pending?: PendingRequest | null;
};
const emptyStored = (projectId = '', chatId = ''): StoredChat => ({
  v: 1, chatId, projectId, messages: [], versions: [], currentVersionId: null, originalPrompt: '',
  lastConstraints: null, quota: null, input: '', prompt: '', phase: 'idle',
  forbidden: [], ranges: {}, netMode: 'any', netMax: '', style: 'auto', brief: '', defectLedger: [], ready: false, showForm: false, pending: null,
});
export const varaPendingKey = (username: string) => 'vara-ai-pending-v1:' + username;
export const varaDraftKey = (username: string) => 'vara-ai-draft-v1:' + username;
export const varaHistoryKey = (username: string, projectId: string) => 'vara-ai-history-v1:' + username + ':' + projectId;
type HistoryEntry = {
  id: string;
  projectId: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
  versions: CircuitVersion[];
  currentVersionId: string | null;
  originalPrompt: string;
  lastConstraints: AiConstraints | null;
  brief?: string;
  defectLedger?: DefectLedgerEntry[];
};
function loadHistory(username: string, projectId: string): HistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(varaHistoryKey(username, projectId));
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => x && x.id && (Array.isArray(x.messages) || Array.isArray(x.versions))) : [];
  } catch { return []; }
}
function saveHistoryList(username: string, projectId: string, list: HistoryEntry[]): void {
  try {
    window.localStorage.setItem(varaHistoryKey(username, projectId), JSON.stringify(list.slice(0, 25)));
  } catch {
    try {
      const trimmed = list.slice(0, 10).map((e) => ({ ...e, messages: e.messages.slice(-20), versions: e.versions.slice(-3) }));
      window.localStorage.setItem(varaHistoryKey(username, projectId), JSON.stringify(trimmed));
    } catch { /* ignore storage quota */ }
  }
}
export function readVaraDraft(username: string): string {
  try { return window.localStorage.getItem(varaDraftKey(username)) ?? ''; } catch { return ''; }
}
export function readVaraPending(username: string): PendingRequest | null {
  try {
    const raw = window.localStorage.getItem(varaPendingKey(username));
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p?.requestId || !p?.value || Date.now() - (p.startedAt || 0) > 2 * 60 * 60 * 1000) return null;
    return p as PendingRequest;
  } catch { return null; }
}
function loadStored(username: string, projectId: string): StoredChat {
  try {
    const raw = window.localStorage.getItem('vara-ai-chat-v1:' + username + ':' + projectId);
    const pendingAll = readVaraPending(username);
    const pendingOnly = pendingAll?.projectId === projectId ? pendingAll : null;
    if (!raw) { const e = emptyStored(projectId, pendingOnly?.chatId || uid()); e.pending = pendingOnly; if (pendingOnly) { e.phase = pendingOnly.mode === 'discuss' ? 'thinking' : 'building'; e.messages = pendingOnly.history ?? []; e.prompt = pendingOnly.originalPrompt || pendingOnly.value; e.originalPrompt = e.prompt; } return e; }
    const d = JSON.parse(raw);
    if (!d || d.v !== 1 || !Array.isArray(d.messages) || !Array.isArray(d.versions)) { const e = emptyStored(projectId, pendingOnly?.chatId || uid()); e.pending = pendingOnly; if (pendingOnly) e.phase = pendingOnly.mode === 'discuss' ? 'thinking' : 'building'; return e; }
    const base = { ...emptyStored(projectId), ...d, projectId } as StoredChat;
    if (!base.chatId) base.chatId = pendingOnly?.chatId || uid();
    base.messages = base.messages.slice(-60);
    base.versions = base.versions.filter((x) => x?.circuit?.networks).slice(-20);
    if (!base.versions.some((x) => x.id === base.currentVersionId)) {
      base.currentVersionId = base.versions[base.versions.length - 1]?.id ?? null;
    }
    // A pending request survives a preview/app reload: keep the typing
    // phase and resume it once on mount with the same requestId (server
    // quota reserve is idempotent and an exact repeat returns from memory
    // with no quota). Stale pendings (>2h) are dropped, not surprise-built.
    if (base.pending && (Date.now() - (base.pending.startedAt || 0) > 2 * 60 * 60 * 1000 || !base.pending.requestId || !base.pending.value)) base.pending = null;
    // The separate tiny pending key is authoritative: the big chat blob
    // (versions/projects) can exceed localStorage quota and silently fail
    // to save, which used to lose the pending request on preview reload.
    base.pending = (pendingOnly?.chatId === base.chatId ? pendingOnly : null) ?? (base.pending?.projectId === projectId && base.pending?.chatId === base.chatId ? base.pending : null);
    if (base.pending) base.phase = base.pending.mode === 'discuss' ? 'thinking' : 'building';
    else if (base.phase === 'building' || base.phase === 'thinking') base.phase = base.currentVersionId ? 'done' : base.prompt ? 'discuss' : 'idle';
    return base;
  } catch { return emptyStored(projectId, uid()); }
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

type Phase = 'idle' | 'discuss' | 'thinking' | 'constraints' | 'building' | 'done' | 'error' | 'irrelevant' | 'ambiguous';

/** Streaming-like reveal: types the text out a few chars at a time. */
const StreamText: React.FC<{ text: string; onTick?: () => void }> = ({ text, onTick }) => {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    const id = window.setInterval(() => {
      setShown((n) => {
        if (n >= text.length) {
          window.clearInterval(id);
          return n;
        }
        return Math.min(text.length, n + 3);
      });
      onTick?.();
    }, 24);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <span>
      {text.slice(0, shown)}
      {shown < text.length && <span className="vara-ai-caret" aria-hidden="true" />}
    </span>
  );
};

const AiAvatar: React.FC = () => (
  <img
    src={varaEmblem}
    alt=""
    className="vara-ai-avatar mt-0.5 h-8 w-8 shrink-0 rounded-full border border-[#2B3644] bg-[#131922] object-cover"
  />
);

/** AI row: avatar at the inline-start, bubble beside it (RTL aware). */
const AiRow: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="vara-ai-msg flex items-start gap-2">
    <AiAvatar />
    <div className="min-w-0 max-w-[86%] rounded-2xl rounded-ss-md bg-[#1E2733] border border-[#2B3644] px-3.5 py-2.5 text-sm leading-6 text-[#E8EAED]">
      {children}
    </div>
  </div>
);

export const VaraAiChat: React.FC<VaraAiChatProps> = ({ username, projectId, canUseAi, onLocked, onAiCircuit, onAiFeedback, onLoadCircuit, onOpenEditor }) => {
  const { t, lang } = useI18n();
  const [initial] = useState<StoredChat>(() => loadStored(username, projectId));
  const [chatId, setChatId] = useState(initial.chatId);
  const [phase, setPhase] = useState<Phase>(initial.phase);
  const [input, setInput] = useState(() => readVaraDraft(username) || initial.input);
  const [prompt, setPrompt] = useState(initial.prompt);
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState<{ remaining: number | null; limit: number | null; unlimited?: boolean } | null>(initial.quota);
  const [forbidden, setForbidden] = useState<AiCategory[]>(initial.forbidden);
  const [ranges, setRanges] = useState<Partial<Record<AiCategory, { min: string; max: string }>>>(initial.ranges);
  const [netMode, setNetMode] = useState<'minimum' | 'any'>(initial.netMode);
  const [answers, setAnswers] = useState<Record<string,string>>({});
  const [style, setStyle] = useState<'auto' | 'classic' | 'sfc'>(initial.style ?? 'auto');
  const [irMode, setIrMode] = useState<'auto' | 'off'>(() => {
    try { return window.localStorage.getItem('vara-ir-mode') === 'off' ? 'off' : 'auto'; } catch { return 'auto'; }
  });
  const toggleIrMode = () => {
    const next: 'auto' | 'off' = irMode === 'auto' ? 'off' : 'auto';
    setIrMode(next);
    try { window.localStorage.setItem('vara-ir-mode', next); } catch { /* ignore */ }
  };
  const requestIdRef = useRef<string>('');
  const nextRequestId = (existing?: string) => { requestIdRef.current = existing || (globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + Math.random()); return requestIdRef.current; };
  const [pending, setPending] = useState<PendingRequest | null>(initial.pending ?? null);
  const pendingRef = useRef<PendingRequest | null>(initial.pending ?? null);
  // In-flight registry: a request launched in this mount must never be
  // relaunched by the recovery interval/focus handler (that duplicated
  // every Studio request still pending at the next 5s tick).
  const inFlightRef = useRef<Set<string>>(new Set());
  // Synchronous storage write BEFORE the network call: a preview reload
  // mid-build must find the pending request + chat already saved. If
  // storage is full (many large versions), trim versions/messages and retry
  // so the pending request itself is never the thing that gets lost.
  const writeStoredSync = (patch: Partial<StoredChat>) => {
    try {
      const raw = window.localStorage.getItem('vara-ai-chat-v1:' + username + ':' + projectId);
      const cur = raw ? JSON.parse(raw) : {};
      const data = { ...emptyStored(projectId, chatId), ...cur, ...patch, projectId, chatId };
      try { window.localStorage.setItem('vara-ai-chat-v1:' + username + ':' + projectId, JSON.stringify(data)); }
      catch { data.versions = (data.versions ?? []).slice(-5); data.messages = (data.messages ?? []).slice(-30); window.localStorage.setItem('vara-ai-chat-v1:' + username + ':' + projectId, JSON.stringify(data)); }
    } catch { /* storage unavailable: in-memory pending still resumes in-session */ }
  };
  const beginPending = (p0: PendingRequest, history: ChatMessage[], promptValue: string, orig: string) => {
    const p: PendingRequest = { ...p0, projectId, chatId };
    inFlightRef.current.add(p.requestId);
    pendingRef.current = p; setPending(p);
    // Tiny pending record FIRST, on its own key, before any network call
    // and before the big chat blob: quota failure on versions/messages
    // can never take the pending request down with it.
    const pendingJson = JSON.stringify({ ...p, history: history.slice(-12) });
    try { window.localStorage.setItem(varaPendingKey(username), pendingJson); }
    catch {
      // Storage full (many versions/projects): trim the big chat blob and
      // retry; the tiny pending record must never be the thing lost.
      try {
        const raw = window.localStorage.getItem('vara-ai-chat-v1:' + username + ':' + projectId);
        const cur = raw ? JSON.parse(raw) : {};
        cur.versions = (cur.versions ?? []).slice(-2); cur.messages = (cur.messages ?? []).slice(-10);
        window.localStorage.setItem('vara-ai-chat-v1:' + username + ':' + projectId, JSON.stringify(cur));
        window.localStorage.setItem(varaPendingKey(username), pendingJson);
      } catch {
        try { window.localStorage.removeItem('vara-ai-chat-v1:' + username + ':' + projectId); window.localStorage.setItem(varaPendingKey(username), pendingJson); } catch { /* in-memory still works */ }
      }
    }
    writeStoredSync({ pending: p, messages: history.slice(-60), prompt: promptValue, originalPrompt: orig, phase: p.mode === 'discuss' ? 'thinking' : 'building', input: '' });
    return p.requestId;
  };
  const finishPending = (requestId: string) => {
    inFlightRef.current.delete(requestId);
    if (pendingRef.current?.requestId !== requestId) return;
    pendingRef.current = null; setPending(null);
    try { window.localStorage.removeItem(varaPendingKey(username)); } catch { /* ignore */ }
    writeStoredSync({ pending: null });
  };
  const [netMax, setNetMax] = useState(initial.netMax);
  const [messages, setMessages] = useState<ChatMessage[]>(initial.messages);
  const [versions, setVersions] = useState<CircuitVersion[]>(initial.versions);
  const [currentVersionId, setCurrentVersionId] = useState<string | null>(initial.currentVersionId);
  const [originalPrompt, setOriginalPrompt] = useState(initial.originalPrompt);
  const [lastConstraints, setLastConstraints] = useState<AiConstraints | null>(initial.lastConstraints);
  const currentVersion = versions.find((v) => v.id === currentVersionId) ?? versions[versions.length - 1] ?? null;
  const [brief, setBrief] = useState(initial.brief ?? '');
  const [defectLedger, setDefectLedger] = useState<DefectLedgerEntry[]>(Array.isArray(initial.defectLedger) ? initial.defectLedger : []);
  const ledgerRef = useRef<DefectLedgerEntry[]>(Array.isArray(initial.defectLedger) ? initial.defectLedger : []);
  useEffect(() => { ledgerRef.current = defectLedger; }, [defectLedger]);
  const extractClientTargets = (txt: string): string[] => {
    const addrs = (txt.match(/\b(?:[IQM]\d+\.[0-7]|[TC]\d+|MW\d+|MD\d+)\b/gi) ?? []).map((x) => x.toUpperCase());
    const nets = [...txt.matchAll(/(?:شبکه|network|net)\s*([0-9۰-۹]+)/gi)].map((m) => 'net:' + m[1]);
    return Array.from(new Set([...addrs, ...nets])).slice(0, 12);
  };
  const registerDefect = (text: string, versionNum: number): DefectLedgerEntry[] => {
    const clean = text.trim();
    if (!clean) return ledgerRef.current;
    const targets = extractClientTargets(clean);
    const words = (s: string) => new Set(s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter((w) => w.length > 2));
    const curWords = words(clean);
    const cur = [...ledgerRef.current];
    let matchIdx = -1;
    for (let i = 0; i < cur.length; i++) {
      const e = cur[i];
      const ew = words(e.text);
      const inter = [...curWords].filter((w) => ew.has(w)).length;
      const sim = inter / Math.max(1, Math.min(curWords.size, ew.size));
      const sameTarget = targets.length > 0 && targets.some((t) => e.targets.includes(t));
      if (sim >= 0.55 || (sameTarget && sim >= 0.3)) { matchIdx = i; break; }
    }
    if (matchIdx >= 0) {
      const prev = cur[matchIdx];
      cur[matchIdx] = {
        ...prev,
        text: clean.length >= prev.text.length ? clean.slice(0, 800) : prev.text,
        version: versionNum,
        status: 'repeated',
        repeatCount: (prev.repeatCount || 1) + 1,
        targets: Array.from(new Set([...prev.targets, ...targets])).slice(0, 16),
      };
    } else {
      cur.push({
        id: 'd' + (cur.length + 1) + '_' + Date.now().toString(36).slice(-3),
        text: clean.slice(0, 800),
        expected: '',
        version: versionNum,
        status: 'open',
        repeatCount: 1,
        targets,
        attempts: [],
      });
    }
    const next = cur.slice(-30);
    ledgerRef.current = next;
    setDefectLedger(next);
    return next;
  };
  const [ready, setReady] = useState(initial.ready ?? false);
  const [showForm, setShowForm] = useState(initial.showForm ?? false);
  const [feedbackReason, setFeedbackReason] = useState('');
  const [showReason, setShowReason] = useState(false);
  const [chatMode, setChatMode] = useState<'chat' | 'modify'>('chat');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyMessage = async (id: string, text: string) => {
    const clean = String(text ?? '');
    if (!clean) return;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(clean); ok = true; }
    } catch { /* fallback below */ }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = clean;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch { /* ignore */ }
    }
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    }
  };
  const [showHistory, setShowHistory] = useState(false);
  const [historyList, setHistoryList] = useState<HistoryEntry[]>(() => loadHistory(username, projectId));
  const upsertCurrentToHistory = (msgs: ChatMessage[], vers: CircuitVersion[], curVid: string | null, orig: string) => {
    if (!msgs.length && !vers.length) return;
    const firstUser = msgs.find((m) => m.role === 'user')?.text?.trim() || orig.trim();
    const lastCircuitName = vers[vers.length - 1]?.circuit?.name;
    const title = String(lastCircuitName || firstUser || (lang === 'fa' ? 'گفت‌وگوی Vara AI' : 'Vara AI Chat')).slice(0, 72);
    const entry: HistoryEntry = {
      id: chatId,
      projectId,
      title,
      updatedAt: Date.now(),
      messages: msgs.slice(-60),
      versions: vers.slice(-10),
      currentVersionId: curVid,
      originalPrompt: orig,
      lastConstraints,
      brief,
      defectLedger: ledgerRef.current,
    };
    setHistoryList((prev) => {
      const next = [entry, ...prev.filter((x) => x.id !== chatId)].slice(0, 25);
      saveHistoryList(username, projectId, next);
      return next;
    });
  };
  const restoreHistoryEntry = (entry: HistoryEntry) => {
    if (phase === 'building' || phase === 'thinking') return;
    upsertCurrentToHistory(messages, versions, currentVersionId, originalPrompt || prompt);
    setChatId(entry.id);
    setMessages(entry.messages ?? []);
    setVersions(entry.versions ?? []);
    setCurrentVersionId(entry.currentVersionId ?? entry.versions?.[entry.versions.length - 1]?.id ?? null);
    setOriginalPrompt(entry.originalPrompt ?? '');
    setPrompt(entry.originalPrompt ?? '');
    setLastConstraints(entry.lastConstraints ?? null);
    setBrief(entry.brief ?? '');
    const restoredLedger = Array.isArray(entry.defectLedger) ? entry.defectLedger : [];
    ledgerRef.current = restoredLedger;
    setDefectLedger(restoredLedger);
    setPhase((entry.versions ?? []).length > 0 ? 'done' : (entry.messages ?? []).length > 0 ? 'discuss' : 'idle');
    setChatMode('chat');
    setError(null);
    setShowHistory(false);
  };
  const installHistoryCircuit = (entry: HistoryEntry) => {
    const v = entry.versions?.find((x) => x.id === entry.currentVersionId) ?? entry.versions?.[entry.versions.length - 1];
    if (!v?.circuit) return;
    restoreHistoryEntry(entry);
    onLoadCircuit(v.circuit);
    onOpenEditor();
  };
  const deleteHistoryEntry = (id: string) => {
    setHistoryList((prev) => {
      const next = prev.filter((x) => x.id !== id);
      saveHistoryList(username, projectId, next);
      return next;
    });
  };
  const clearAllHistory = () => {
    if (!window.confirm(lang === 'fa' ? 'همهٔ تاریخچهٔ گفت‌وگوها و مدارهای ذخیره‌شده پاک شود؟' : 'Delete all saved chat & circuit history?')) return;
    setHistoryList([]);
    saveHistoryList(username, projectId, []);
  };
  const submitFeedback = async (positive: boolean) => {
    if (!canUseAi || !currentVersion || !onAiFeedback) return;
    const r = await onAiFeedback({
      prompt: originalPrompt || prompt, constraints: lastConstraints ?? undefined,
      circuit: currentVersion.circuit, explanation: currentVersion.explanation,
      provider: currentVersion.provider, requestHash: currentVersion.requestHash,
      version: currentVersion.version, positive, reason: positive ? '' : feedbackReason.trim(),
    });
    if (r.ok) {
      setVersions((prev) => prev.map((v) => v.id === currentVersion.id ? { ...v, feedback: positive ? 'correct' : 'wrong' } : v));
      appendMessage({ role: 'assistant', kind: 'answer', text: t(positive ? 'menu.aiFeedbackThanks' : 'menu.aiFeedbackWrongThanks') + (!positive && (r as any).suggestions?.length ? '\n\n' + (lang==='fa'?'پیشنهادها:':'Suggestions:') + '\n• ' + (r as any).suggestions.join('\n• ') : '') });
      setShowReason(false); setFeedbackReason('');
    }
  };

  // Conversation memory: chat, draft, form and every circuit version survive
  // leaving the tab and restarting the app (per account, on this device).
  useEffect(() => {
    try {
      const data: StoredChat = {
        v: 1, chatId, projectId, messages: messages.slice(-60), versions: versions.slice(-20),
        currentVersionId, originalPrompt, lastConstraints, quota, input, prompt,
        phase, forbidden, ranges, netMode, netMax, style, brief, defectLedger, ready, showForm, pending: pendingRef.current,
      };
      window.localStorage.setItem('vara-ai-chat-v1:' + username + ':' + projectId, JSON.stringify(data));
    } catch { /* storage full/unavailable: chat still works in memory */ }
  }, [username, projectId, chatId, messages, versions, currentVersionId, originalPrompt, lastConstraints, quota, input, prompt, phase, forbidden, ranges, netMode, netMax, style, brief, defectLedger, ready, showForm, pending]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const scrollToEnd = () => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };
  useEffect(scrollToEnd, [phase, error, messages, versions]);

  const appendMessage = (m: Omit<ChatMessage, 'id'>) =>
    setMessages((prev) => [...prev, { ...m, id: uid() }].slice(-60));

  const revise = async (value: string, history: ChatMessage[], resumeId?: string, resumeStartedAt?: number, ledgerOverride?: DefectLedgerEntry[]) => {
    if (!canUseAi || !currentVersion) return;
    const activeLedger = ledgerOverride ?? registerDefect(value, currentVersion.version);
    const rid = beginPending({ projectId, chatId, mode: 'revision', value, requestId: nextRequestId(resumeId), startedAt: resumeStartedAt ?? Date.now(), history, originalPrompt: originalPrompt || prompt, brief }, history, prompt, originalPrompt || prompt);
    setPhase('building');
    setError(null);
    const context = {
      projectId, chatId,
      mode: 'revision',
      irMode,
      currentCircuit: currentVersion.circuit,
      ...(currentVersion.ir ? { irSpec: currentVersion.ir } : {}),
      originalPrompt: originalPrompt || history.find((m) => m.role === 'user')?.text || '',
      brief,
      defectLedger: activeLedger,
      history: history.slice(-12).map((m) => ({
        role: m.role,
        text: m.text ?? (m.kind === 'done' ? 'Circuit version ' + (m.version ?? '') + ' built.' : m.kind === 'revisionDone' ? 'Corrected version ' + (m.version ?? '') + ' built.' : ''),
      })).filter((m) => m.text),
    };
    const r = await onAiCircuit(value, lastConstraints ?? undefined, context, rid);
    finishPending(rid);
    if (r.unlimited || (r.remaining != null && r.limit != null)) setQuota({ remaining: r.remaining ?? null, limit: r.limit ?? null, unlimited: r.unlimited });
    if (r.ok && r.answer && !r.circuit) {
      if (r.brief) setBrief(r.brief);
      appendMessage({ role: 'assistant', kind: 'answer', text: r.answer });
      setPhase('done');
      return;
    }
    if (!r.ok || !r.circuit) {
      const msg = r.error ?? t('menu.aiError');
      const failedLedger = activeLedger.map((d) =>
        d.status !== 'applied'
          ? { ...d, attempts: [...d.attempts.slice(-5), { round: currentVersion.version, summary: value.slice(0, 120), result: msg.slice(0, 200) }] }
          : d
      );
      ledgerRef.current = failedLedger;
      setDefectLedger(failedLedger);
      setError(msg);
      const isFaMsg = /[\u0600-\u06FF]/.test(value + ' ' + (originalPrompt || prompt));
      appendMessage({ role: 'assistant', kind: 'error', text: msg + ((r as any).suggestions?.length ? '\n\n' + (isFaMsg?'پیشنهادها:':'Suggestions:') + '\n• ' + (r as any).suggestions.join('\n• ') : '') });
      setPhase('error');
      return;
    }
    const nextVersion = (versions[versions.length - 1]?.version ?? 0) + 1;
    const appliedIds = new Set(Array.isArray(r.ledgerUpdates) ? r.ledgerUpdates.map((u) => u.id) : activeLedger.map((d) => d.id));
    const updatedLedger = activeLedger.map((d) =>
      appliedIds.has(d.id)
        ? { ...d, status: 'applied' as const, version: nextVersion, attempts: [...d.attempts.slice(-5), { round: nextVersion, summary: value.slice(0, 120), result: 'applied' }] }
        : d
    );
    ledgerRef.current = updatedLedger;
    setDefectLedger(updatedLedger);
    const entry: CircuitVersion = { projectId, chatId, id: uid(), version: nextVersion, createdAt: Date.now(), circuit: r.circuit, ...(r.ir ? { ir: r.ir } : {}), explanation: r.explanation, provider: r.provider, requestHash: r.requestHash };
    setVersions((prev) => [...prev, entry].slice(-20));
    setCurrentVersionId(entry.id);
    setReady(false);
    // Keep brief persistent across ALL revisions!
    appendMessage({ role: 'assistant', kind: 'revisionDone', version: nextVersion, text: [r.explanation, r.scenario].filter(Boolean).join('\n\n'), warnings: Array.isArray(r.warnings) && r.warnings.length ? r.warnings : undefined });
    setPhase('done');
  };

  const discuss = async (value: string, history: ChatMessage[], orig: string, resumeId?: string, resumeStartedAt?: number) => {
    if (!canUseAi) return;
    const rid = beginPending({ projectId, chatId, mode: 'discuss', value, requestId: nextRequestId(resumeId), startedAt: resumeStartedAt ?? Date.now(), history, originalPrompt: orig, brief }, history, orig, orig);
    setPhase('thinking');
    setError(null);
    const context = {
      projectId, chatId,
      mode: 'discuss',
      currentCircuit: currentVersion?.circuit,
      originalPrompt: orig,
      brief,
      defectLedger: ledgerRef.current,
      history: history.slice(-12).map((m) => ({ role: m.role, text: m.text ?? '' })).filter((m) => m.text),
    };
    const r = await onAiCircuit(value, undefined, context, rid);
    finishPending(rid);
    if (r.unlimited || (r.remaining != null && r.limit != null)) setQuota({ remaining: r.remaining ?? null, limit: r.limit ?? null, unlimited: r.unlimited });
    if (r.ok && (r.answer || r.brief || r.ready === true)) {
      const rawAns = String(r.answer || '').trim();
      const rawBrief = String(r.brief || '').trim();
      const isEcho = (txt: string) => txt && txt.replace(/\s+/g, ' ') === value.replace(/\s+/g, ' ');
      const planText = (rawAns && !isEcho(rawAns)) ? rawAns : (rawBrief && !isEcho(rawBrief) ? rawBrief : '');
      const canProceed = Boolean(planText && planText.length >= 20 && r.ready === true);
      if (canProceed && rawBrief && !isEcho(rawBrief)) setBrief(rawBrief);
      else if (canProceed && !brief) setBrief(planText.slice(0, 900));
      setReady(canProceed);
      appendMessage({
        role: 'assistant',
        kind: 'answer',
        text: planText || (lang === 'fa' ? 'پاسخ تحلیل آماده نشد؛ لطفاً یک بار دیگر ارسال را بزن تا برنامهٔ مدار قبل از ساخت آماده شود.' : 'Analysis plan was empty; please resend once so I can prepare the plan before building.'),
      });
      setPhase(currentVersion ? 'done' : 'discuss');
      return;
    }
    const msg = r.error ?? t('menu.aiError');
    setError(msg);
    appendMessage({ role: 'assistant', kind: 'error', text: msg + ((r as any).suggestions?.length ? '\n\n' + (lang==='fa'?'پیشنهادها:':'Suggestions:') + '\n• ' + (r as any).suggestions.join('\n• ') : '') });
    setPhase(currentVersion ? 'done' : 'discuss');
  };

  const send = (text: string) => {
    if (!canUseAi) { onLocked?.(); return; }
    const value = text.trim();
    if (!value || phase === 'building' || phase === 'thinking') return;
    setInput('');
    try { window.localStorage.removeItem(varaDraftKey(username)); } catch { /* ignore */ }
    setError(null);
    const userMsg: ChatMessage = { id: uid(), role: 'user', text: value };
    const history = [...messages, userMsg].slice(-60);
    setMessages(history);
    // Confirming an agreed plan builds/revises immediately (short approval words).
    const isApproval = /^(تایید|تأیید|اوکی|باشه|بساز|بسازش|شروع کن|درسته|عالیه|ok|okay|yes|build|go ahead|confirm|start)[!.\s]*$/i.test(value);
    if (!currentVersion && (phase === 'discuss' || ready) && brief && isApproval) {
      void build(brief, history, originalPrompt || prompt);
      return;
    }
    if (currentVersion && (ready || brief) && isApproval) {
      const lastFault = [...messages].reverse().find((m) => m.role === 'user')?.text ?? '';
      void revise(brief || lastFault || value, history);
      return;
    }
    // Plan-first: standalone new circuit requests go through free analysis first
    // so the user can review/edit the plan before spending quota to build.
    const explicitAboutCurrent = /مشکل|خراب|اشتباه|اصلاح|درستش کن|تغییر بده|اضافه کن|حذف کن|چرا|سؤال|سوال|fault in|fix it|change it|add a|remove|why|\?|؟/.test(value);
    const wantsDiscussEarly = /به\s*نظرت|پیشنهاد|مشورت|فکر می.?کنی|what do you think|suggest|advice|discuss/i.test(value);
    if (!currentVersion && phase === 'idle' && value.length >= 20 && !explicitAboutCurrent && !wantsDiscussEarly && classifyAiRequest(value) === 'circuit') {
      setPrompt(value); setOriginalPrompt(value); setBrief(''); setReady(false);
      void discuss(value, history, value);
      return;
    }
    // With a circuit in this chat, talk freely like a personal agent by default.
    // Route to revise() ONLY when the user explicitly selects "اصلاح مدار" mode
    // or writes a clear circuit-change command.
    if (currentVersion) {
      const wantsQuestion = /[؟?]/.test(value) || /چرا|چطور|چگونه|چیست|چیه|کدام|کدوم|توضیح|معنی|نقش|به\s*نظرت|پیشنهاد|مشورت|فکر می.?کنی|خوبه|خوب شد|why|how|what|when|which|explain|meaning|suggest|opinion/i.test(value);
      const isFaultReport = /ایراد|هنوز|باگ|اشکال|خراب|غلط|اشتباه|نمی.?مونه|صفر میشه|قطع نمیشه|روشن نمیشه|کار نمیکنه|کار نمی‌کنه|خاموش میشه|ادامه نمیده|ادامه نمی‌ده|برنمی.?گرده|از اول شروع|bug|still wrong|still broken|doesn'?t work|not working|keeps resetting|turns off|never turns/i.test(value);
      const wantsModify = /اصلاح کن|درستش کن|تغییر بده|عوض کن|اضافه کن|حذف کن|بردار|بذار|بگذار|fix it|change it|modify|update it|add |remove |replace /i.test(value);
      // Always record fault reports into the persistent defect ledger — even if phrased as a question!
      if (isFaultReport || wantsModify || chatMode === 'modify') {
        const nextLedger = registerDefect(value, currentVersion.version);
        if (chatMode === 'modify' || (wantsModify && !wantsQuestion) || (isFaultReport && !wantsQuestion)) {
          void revise(value, history, undefined, undefined, nextLedger);
          return;
        }
      }
      void discuss(value, history, originalPrompt || prompt);
      return;
    }
    // Pre-build discussion: follow-ups answer clarifying questions or refine
    // the design; they never consume circuit quota.
    if (prompt && (phase === 'discuss' || phase === 'constraints' || phase === 'error')) {
      void discuss(value, history, originalPrompt || prompt);
      return;
    }
    setPrompt(value);
    if (!originalPrompt) setOriginalPrompt(value);
    setForbidden([]);
    setRanges({});
    setNetMode('any');
    setNetMax('');
    setAnswers({});
    const kind = classifyAiRequest(value);
    if (kind !== 'circuit') {
      appendMessage({ role: 'assistant', kind: kind === 'irrelevant' ? 'notCircuit' : 'ambiguous' });
      setPhase(kind);
      return;
    }
    // Plan-first: always analyze & present the plan (free) before building.
    void discuss(value, history, value);
  };

  const build = async (briefOverride?: string, historyOverride?: ChatMessage[], promptOverride?: string, resumeId?: string, resumeStartedAt?: number) => {
    if (!canUseAi) return;
    const constraints: AiConstraints = { forbidden: [], ranges: {}, networkMode: 'any', style: 'auto', process: {} };
    setPhase('building');
    setError(null);
    setLastConstraints(constraints);
    const buildPrompt = promptOverride || originalPrompt || prompt;
    const history = historyOverride ?? messages;
    const rid = beginPending({ projectId, chatId, mode: 'build', value: buildPrompt, requestId: nextRequestId(resumeId), startedAt: resumeStartedAt ?? Date.now(), history, originalPrompt: buildPrompt, brief: briefOverride ?? brief }, history, buildPrompt, buildPrompt);
    const r = await onAiCircuit(buildPrompt, constraints, { projectId, chatId, mode: 'build', irMode, originalPrompt: buildPrompt, brief: briefOverride ?? brief, history: [] }, rid);
    if (!r.ok || !r.circuit) {
      const isFaMsg = /[\u0600-\u06FF]/.test(buildPrompt);
      const failMsg = (r.error ?? t('menu.aiError')) + ((r as any).suggestions?.length ? '\n\n' + (isFaMsg?'پیشنهادها:':'Suggestions:') + '\n• ' + (r as any).suggestions.join('\n• ') : '');
      writeStoredSync({ messages: [...history, { id: uid(), role: 'assistant' as const, kind: 'error' as const, text: failMsg }].slice(-60), phase: 'discuss', prompt: buildPrompt, originalPrompt: buildPrompt });
    }
    // Persist the result BEFORE clearing pending: a reload between the
    // response and the React persistence effect must not lose the circuit.
    if (r.ok && r.circuit) {
      const entry0: CircuitVersion = { projectId, chatId, id: uid(), version: 1, createdAt: Date.now(), circuit: r.circuit, ...(r.ir ? { ir: r.ir } : {}), explanation: r.explanation, provider: r.provider, requestHash: r.requestHash };
      writeStoredSync({ versions: [entry0], currentVersionId: entry0.id, messages: [...history, { id: uid(), role: 'assistant' as const, kind: 'done' as const, version: 1, text: [r.explanation, r.scenario].filter(Boolean).join('\n\n'), warnings: Array.isArray(r.warnings) && r.warnings.length ? r.warnings : undefined }].slice(-60), phase: 'done', prompt: buildPrompt, originalPrompt: buildPrompt });
    }
    finishPending(rid);
    if (r.unlimited || (r.remaining != null && r.limit != null)) setQuota({ remaining: r.remaining ?? null, limit: r.limit ?? null, unlimited: r.unlimited });
    if (!r.ok || !r.circuit) {
      const msg = r.error ?? t('menu.aiError');
      setError(msg);
      const isFaMsg = /[\u0600-\u06FF]/.test(buildPrompt);
      appendMessage({ role: 'assistant', kind: 'error', text: msg + ((r as any).suggestions?.length ? '\n\n' + (isFaMsg?'پیشنهادها:':'Suggestions:') + '\n• ' + (r as any).suggestions.join('\n• ') : '') });
      setPhase('discuss');
    } else {
      const entry: CircuitVersion = { projectId, chatId, id: uid(), version: 1, createdAt: Date.now(), circuit: r.circuit, explanation: r.explanation, provider: r.provider, requestHash: r.requestHash };
      setVersions([entry]);
      setCurrentVersionId(entry.id);
      setReady(false);
      // Keep brief persistent after build so revisions never lose agreed requirements!
      appendMessage({ role: 'assistant' as const, kind: 'done' as const, version: 1, text: [r.explanation, r.scenario].filter(Boolean).join('\n\n'), warnings: Array.isArray(r.warnings) && r.warnings.length ? r.warnings : undefined });
      setPhase('done');
    }
  };

  const resumeStateRef = useRef<{ id: string; at: number; inFlight: boolean }>({ id: '', at: 0, inFlight: false });
  useEffect(() => {
    if (!canUseAi) return; // never auto-resume pending AI for free/trial
    const tryResume = () => {
      const p = readVaraPending(username) ?? initial.pending;
      if (!p || p.projectId !== projectId || p.chatId !== chatId) return;
      if (pendingRef.current && pendingRef.current.requestId !== p.requestId) return;
      const st = resumeStateRef.current;
      if (inFlightRef.current.has(p.requestId)) return;
      if (st.inFlight && st.id === p.requestId) return;
      // Watchdog: a pending request older than 100s with no result must
      // surface a visible error, never sit silent as a prompt-only chat.
      if (Date.now() - (p.startedAt || 0) > 170000) {
        resumeStateRef.current = { id: p.requestId, at: Date.now(), inFlight: false };
        const msg = t('menu.aiErrTimeout');
        writeStoredSync({ messages: [...(p.history ?? []), { id: uid(), role: 'assistant' as const, kind: 'error' as const, text: msg }].slice(-60), phase: 'discuss', prompt: p.originalPrompt || p.value, originalPrompt: p.originalPrompt || p.value });
        finishPending(p.requestId);
        appendMessage({ role: 'assistant', kind: 'error', text: msg });
        setPhase('discuss');
        return;
      }
      if (st.id === p.requestId && Date.now() - st.at < 45000) return;
      resumeStateRef.current = { id: p.requestId, at: Date.now(), inFlight: true };
      const done = () => { if (resumeStateRef.current.id === p.requestId) resumeStateRef.current.inFlight = false; };
      if (p.mode === 'build') void build(p.brief ?? '', p.history, p.originalPrompt || p.value, p.requestId, p.startedAt).finally(done);
      else if (p.mode === 'revision') void revise(p.value, p.history, p.requestId, p.startedAt).finally(done);
      else void discuss(p.value, p.history, p.originalPrompt || p.value, p.requestId, p.startedAt).finally(done);
    };
    tryResume();
    const onVis = () => { if (document.visibilityState === 'visible') tryResume(); };
    window.addEventListener('focus', tryResume);
    document.addEventListener('visibilitychange', onVis);
    const iv = window.setInterval(tryResume, 5000);
    return () => { window.removeEventListener('focus', tryResume); document.removeEventListener('visibilitychange', onVis); window.clearInterval(iv); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = () => {
    // Back from the constraints form only; chat memory is kept.
    setPhase('idle');
    setPrompt('');
    setError(null);
    window.setTimeout(() => inputRef.current?.focus(), 50);
  };

  useEffect(() => {
    if (messages.length > 0 || versions.length > 0) {
      upsertCurrentToHistory(messages, versions, currentVersionId, originalPrompt || prompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, versions.length, currentVersionId]);

  const newChat = () => {
    if (phase === 'building' || phase === 'thinking') return;
    upsertCurrentToHistory(messages, versions, currentVersionId, originalPrompt || prompt);
    pendingRef.current = null; setPending(null);
    try { window.localStorage.removeItem('vara-ai-chat-v1:' + username + ':' + projectId); const pp = readVaraPending(username); if (pp?.projectId === projectId && pp?.chatId === chatId) window.localStorage.removeItem(varaPendingKey(username)); window.localStorage.removeItem(varaDraftKey(username)); } catch { /* ignore */ }
    setChatId(uid());
    setMessages([]); setVersions([]); setCurrentVersionId(null);
    setOriginalPrompt(''); setLastConstraints(null);
    setPhase('idle'); setPrompt(''); setInput(''); setError(null); setChatMode('chat'); setShowHistory(false);
    setForbidden([]); setRanges({}); setNetMode('any'); setNetMax(''); setStyle('auto'); setBrief(''); setDefectLedger([]); ledgerRef.current = []; setReady(false); setShowForm(false); setAnswers({});
    window.setTimeout(() => inputRef.current?.focus(), 50);
  };

  const openVersion = (v: CircuitVersion) => {
    if (v.projectId && v.projectId !== projectId) return;
    setCurrentVersionId(v.id);
    onLoadCircuit(v.circuit);
    onOpenEditor();
  };

  const messageText = (m: ChatMessage) => {
    const isFaBody = /[\u0600-\u06FF]/.test(m.text ?? '');
    if (m.kind === 'done') {
      const hdr = isFaBody
        ? `نسخهٔ ${m.version ?? 1} آماده شد و در ویرایشگر قرار گرفت. توضیحش پایین آمده؛ هر سؤالی دربارهٔ این مدار داری همین‌جا بپرس یا ایرادش را بگو تا اصلاحش کنم.`
        : `Version ${m.version ?? 1} is ready and loaded in the editor. Its explanation is below; ask me anything about this circuit here, or describe a fault and I will correct it.`;
      const body = m.warnings?.length && m.text
        ? m.text.replace(/\n*⚠️\s*(نکتهٔ قابل بررسی|Review note):[\s\S]*?(?=\n\n|$)/g, '').trim()
        : (m.text ?? '');
      return hdr + (body ? '\n\n' + body : '');
    }
    if (m.kind === 'revisionDone') {
      const hdr = isFaBody
        ? `نسخهٔ اصلاح‌شدهٔ ${m.version ?? ''} آماده شد و در ویرایشگر قرار گرفت.`
        : `Revised version ${m.version ?? ''} is ready and loaded in the editor.`;
      const body = m.warnings?.length && m.text
        ? m.text.replace(/\n*⚠️\s*(نکتهٔ قابل بررسی|Review note):[\s\S]*?(?=\n\n|$)/g, '').trim()
        : (m.text ?? '');
      return hdr + (body ? '\n\n' + body : '');
    }
    if (m.kind === 'notCircuit') return t('menu.aiNotCircuit');
    if (m.kind === 'ambiguous') return t('menu.aiAmbiguous');
    return m.text ?? '';
  };

  if (!canUseAi) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
        <span className="rounded-full bg-[#2B3644] border border-[#3D4C5E] p-3 text-[#E8EAED]">
          <Lock className="h-6 w-6" />
        </span>
        <p className="text-sm font-bold text-white">{t('menu.tab.ai')}</p>
        <p className="max-w-sm text-xs leading-6 text-[#A7B0BC]">{t('vip.aiLockReason')}</p>
        {onLocked && (
          <button type="button" onClick={onLocked}
            className="min-h-[44px] rounded-lg bg-[#22C55E] px-4 text-xs font-bold text-white cursor-pointer">
            {t('upgrade.titleDefault')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Slide-over History side drawer (right in RTL/Persian, left in LTR/English) */}
      {showHistory && (
        <div className="absolute inset-0 z-30 flex">
          <aside className="flex h-full w-80 max-w-[85vw] flex-col bg-[#19212C] border-e border-[#2B3644] shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[#2B3644] px-3.5 py-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#22C55E]" />
                <span className="text-sm font-bold text-white">{lang === 'fa' ? 'تاریخچه' : 'History'}</span>
                {historyList.length > 0 && (
                  <span className="rounded-full bg-[#2B3644] px-2 py-0.5 text-[11px] font-bold text-[#E8EAED]">{historyList.length}</span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {historyList.length > 0 && (
                  <button type="button" onClick={clearAllHistory} className="rounded-lg bg-[#EF4444] px-2 py-1 text-[11px] font-bold text-white cursor-pointer">
                    {lang === 'fa' ? 'حذف همه' : 'Clear'}
                  </button>
                )}
                <button type="button" onClick={() => setShowHistory(false)} aria-label="close" className="rounded-lg bg-[#2B3644] p-1.5 text-white cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="tia-scroll min-h-0 flex-1 overflow-y-auto p-3">
              {historyList.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#7C8794]">{lang === 'fa' ? 'هنوز گفت‌وگو یا مداری در تاریخچه ذخیره نشده است.' : 'No saved chats or circuits yet.'}</p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {historyList.map((entry) => {
                    const hasCircuit = (entry.versions ?? []).length > 0;
                    const dt = entry.updatedAt ? new Date(entry.updatedAt).toLocaleString(lang === 'fa' ? 'fa-IR' : 'en-US') : '';
                    const isActive = entry.id === chatId;
                    return (
                      <div key={entry.id} className={`rounded-xl border p-2.5 transition-colors ${isActive ? 'bg-[#1E2733] border-[#22C55E]' : 'bg-[#131922] border-[#2B3644]'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-white">{entry.title}</p>
                            <p className="mt-0.5 text-[11px] text-[#7C8794]">
                              {dt} · {entry.messages?.length ?? 0} {lang === 'fa' ? 'پیام' : 'msgs'}{hasCircuit ? ` · ${entry.versions.length} ${lang === 'fa' ? 'مدار' : 'circuit(s)'}` : ''}
                            </p>
                          </div>
                          <button type="button" onClick={() => deleteHistoryEntry(entry.id)} title={lang === 'fa' ? 'حذف' : 'Delete'}
                            className="shrink-0 rounded-lg bg-[#EF4444] p-1.5 text-white cursor-pointer">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="mt-2 flex gap-1.5">
                          <button type="button" onClick={() => restoreHistoryEntry(entry)}
                            className="flex-1 min-h-[34px] rounded-lg bg-[#2B3644] px-2 text-[11px] font-bold text-white cursor-pointer">
                            {lang === 'fa' ? 'باز کردن' : 'Open'}
                          </button>
                          {hasCircuit && (
                            <button type="button" onClick={() => installHistoryCircuit(entry)}
                              className="flex-1 min-h-[34px] rounded-lg bg-[#22C55E] px-2 text-[11px] font-bold text-black cursor-pointer">
                              {lang === 'fa' ? 'نصب مدار' : 'Load'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
          <div className="flex-1 bg-black/40 cursor-pointer" onClick={() => setShowHistory(false)} aria-hidden="true" />
        </div>
      )}
      {/* Chat flow */}
      <div ref={scrollRef} className="tia-scroll min-h-0 flex-1 overflow-y-auto px-3 pt-2 pb-3">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#7C8794]">{t('menu.aiMemoryHint')}</span>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={toggleIrMode}
                title={lang === 'fa' ? 'تغییر فوری بین کامپایلر جدید ControlSpec IR و مسیر قبلی' : 'Instant toggle between ControlSpec IR and Legacy pipeline'}
                className={`flex shrink-0 items-center gap-1 min-h-[38px] rounded-full border px-2.5 text-[11px] font-bold cursor-pointer ${irMode === 'auto' ? 'bg-[#14532D] border-[#22C55E] text-[#86EFAC]' : 'bg-[#1E2733] border-[#EF4444]/60 text-amber-300'}`}>
                {irMode === 'auto' ? (lang === 'fa' ? 'IR جدید' : 'IR: ON') : (lang === 'fa' ? 'مسیر قبلی' : 'Legacy')}
              </button>
              <button type="button" onClick={() => setShowHistory((v) => !v)}
                className={`flex shrink-0 items-center gap-1.5 min-h-[38px] rounded-full border px-3 text-xs font-bold cursor-pointer ${showHistory ? 'bg-[#22C55E] border-[#22C55E] text-black' : 'bg-[#1E2733] border-[#2B3644] text-white'}`}>
                <History className="h-4 w-4" />{lang === 'fa' ? 'تاریخچه' : 'History'}{historyList.length > 0 ? ` (${historyList.length})` : ''}
              </button>
              <button type="button" onClick={newChat} disabled={phase === 'building' || phase === 'thinking'}
                className="flex shrink-0 items-center gap-1.5 min-h-[38px] rounded-full bg-[#1E2733] border border-[#2B3644] px-3 text-xs font-bold text-white cursor-pointer disabled:opacity-50">
                <MessageSquarePlus className="h-4 w-4" />{t('menu.aiNewChat')}
              </button>
            </div>
          </div>
          <AiRow>
            <p className="font-bold text-white">{t('menu.tab.ai')}</p>
            <p>
              <StreamText text={t('menu.aiWelcome')} onTick={scrollToEnd} />
            </p>
          </AiRow>

          {phase === 'idle' && messages.length === 0 && (
            <div className="vara-ai-msg flex flex-wrap gap-2 ps-10">
              {[t('menu.aiExample1'), t('menu.aiExample2'), t('menu.aiExample3')].map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => send(ex)}
                  className="min-h-[40px] rounded-full bg-[#1E2733] border border-[#2B3644] px-3.5 text-[13px] text-[#E8EAED] cursor-pointer transition-colors hover:border-[#22C55E] hover:text-white active:bg-[#2B3644]"
                >
                  {ex}
                </button>
              ))}
            </div>
          )}

          {messages.map((m) => m.role === 'user' ? (
            <div key={m.id} className="vara-ai-msg flex flex-col items-end gap-1">
              <div dir="auto" style={{ unicodeBidi: 'plaintext' }} className="max-w-[86%] rounded-2xl rounded-ee-md bg-[#14532D] border border-[#22C55E]/40 px-3.5 py-2.5 text-sm leading-6 text-white text-start">{m.text}</div>
              {m.text && (
                <button
                  type="button"
                  onClick={() => void copyMessage(m.id, m.text ?? '')}
                  title={lang === 'fa' ? 'کپی پیام' : 'Copy message'}
                  aria-label={lang === 'fa' ? 'کپی پیام' : 'Copy message'}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-[#7C8794] hover:text-white cursor-pointer transition-colors"
                >
                  {copiedId === m.id ? <><Check className="h-3 w-3 text-[#22C55E]" /><span>{lang === 'fa' ? 'کپی شد' : 'Copied'}</span></> : <><Copy className="h-3 w-3" /><span>{lang === 'fa' ? 'کپی' : 'Copy'}</span></>}
                </button>
              )}
            </div>
          ) : (
            <AiRow key={m.id}>
              <div dir="auto" style={{ unicodeBidi: 'plaintext' }} className={(m.kind === 'error' ? 'text-red-300 ' : '') + 'whitespace-pre-line text-start'}>{messageText(m)}</div>
              {m.warnings && m.warnings.length > 0 && (
                <div className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-5 text-amber-200">
                  <div dir={/[\u0600-\u06FF]/.test(m.text ?? '') ? 'rtl' : 'ltr'} className="font-semibold mb-1 text-start">
                    {/[\u0600-\u06FF]/.test(m.text ?? '') ? 'نکتهٔ قابل بررسی (مدار همهٔ تست‌های زیمنس و شبیه‌سازی را گذراند):' : 'Advisory checks (passed all Siemens & simulation tests):'}
                  </div>
                  <div dir="ltr" className="text-left space-y-0.5">
                    {m.warnings.slice(0, 3).map((w, i) => (
                      <div key={i} className="break-words">• {w}</div>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-1.5 flex justify-end">
                <button
                  type="button"
                  onClick={() => void copyMessage(m.id, messageText(m) + (m.warnings?.length ? '\n\n' + m.warnings.map((w) => '• ' + w).join('\n') : ''))}
                  title={lang === 'fa' ? 'کپی پیام' : 'Copy message'}
                  aria-label={lang === 'fa' ? 'کپی پیام' : 'Copy message'}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-[#7C8794] hover:text-white cursor-pointer transition-colors"
                >
                  {copiedId === m.id ? <><Check className="h-3 w-3 text-[#22C55E]" /><span>{lang === 'fa' ? 'کپی شد' : 'Copied'}</span></> : <><Copy className="h-3 w-3" /><span>{lang === 'fa' ? 'کپی' : 'Copy'}</span></>}
                </button>
              </div>
            </AiRow>
          ))}

          {(phase === 'irrelevant' || phase === 'ambiguous') && (
            <div className="vara-ai-msg flex flex-wrap gap-2 ps-10">
              {[t('menu.aiExample1'), t('menu.aiExample2'), t('menu.aiExample3')].map((ex) => (
                <button key={ex} type="button" onClick={() => send(ex)} className="min-h-[40px] rounded-full bg-[#1E2733] border border-[#2B3644] px-3.5 text-[13px] text-[#E8EAED] cursor-pointer transition-colors hover:border-[#22C55E] hover:text-white active:bg-[#2B3644]">{ex}</button>
              ))}
            </div>
          )}

          {(phase === 'building' || phase === 'thinking') && (
            <AiRow>
              <span className="flex items-center gap-2 text-[#A7B0BC]">
                {t(phase === 'thinking' ? 'menu.aiThinking' : 'menu.aiBuilding')}
                <span className="vara-ai-typing" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
              </span>
            </AiRow>
          )}

          {((!currentVersion && phase === 'discuss') || (currentVersion && phase === 'done')) && (ready || brief) && (
            <div className="vara-ai-msg ps-10">
              <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[#1E2733] border border-[#22C55E]/50 p-3">
                <button
                  type="button"
                  onClick={() => {
                    if (currentVersion) {
                      const lastFault = [...messages].reverse().find((m) => m.role === 'user')?.text ?? '';
                      void revise(brief || lastFault, messages);
                    } else {
                      void build(brief, messages, originalPrompt || prompt);
                    }
                  }}
                  className="flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#22C55E] px-4 text-xs font-bold text-black cursor-pointer transition-transform active:scale-[0.98]"
                >
                  <CircuitBoard className="h-4 w-4" />
                  {currentVersion
                    ? (/[\u0600-\u06FF]/.test(originalPrompt || prompt) ? 'تأیید و اعمال اصلاحات' : 'Approve & Apply Changes')
                    : (/[\u0600-\u06FF]/.test(originalPrompt || prompt) ? 'تأیید و ساخت مدار' : 'Approve & Build Circuit')}
                </button>
                <span className="text-[11px] text-[#A7B0BC]">
                  {/[\u0600-\u06FF]/.test(originalPrompt || prompt)
                    ? 'یا اگر تغییری لازم است پایین بنویس (رایگان)'
                    : 'Or reply below to revise this plan (free)'}
                </span>
              </div>
            </div>
          )}

          {currentVersion && phase !== 'building' && (
            <AiRow>
              {defectLedger.length > 0 && (
                <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-lg bg-[#131922] border border-[#2B3644] px-2.5 py-1.5 text-[11px] text-[#A7B0BC]">
                  <span className="font-bold text-white">{lang === 'fa' ? 'دفتر ایرادها:' : 'Defect Ledger:'}</span>
                  <span>{defectLedger.filter((d) => d.status === 'applied').length} {lang === 'fa' ? 'اعمال‌شده' : 'applied'}</span>
                  {defectLedger.some((d) => d.status !== 'applied') && (
                    <span className="text-amber-300">· {defectLedger.filter((d) => d.status !== 'applied').length} {lang === 'fa' ? 'باز/تکراری' : 'open/repeated'}</span>
                  )}
                </div>
              )}
              <p className="flex items-start gap-2">
                <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#22C55E]" />
                <span>{t('menu.aiVersions')}: {t('menu.aiVersion', { version: currentVersion.version })}</span>
              </p>
              {versions.length > 1 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {versions.map((v) => (
                    <button key={v.id} type="button" onClick={() => openVersion(v)}
                      className={`min-h-[36px] rounded-full px-3 text-xs font-bold cursor-pointer ${v.id === currentVersion.id ? 'bg-[#22C55E] text-black' : 'bg-[#2B3644] text-white'}`}>
                      {t('menu.aiVersion', { version: v.version })}
                    </button>
                  ))}
                </div>
              )}
              {!currentVersion.feedback && (
                <div className="mt-3 rounded-xl bg-[#131922] border border-[#2B3644] p-2.5">
                  <p className="text-[13px] font-semibold text-white">{t('menu.aiFeedbackQ')}</p>
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => void submitFeedback(true)}
                      className="flex flex-1 items-center justify-center gap-1.5 min-h-[40px] rounded-lg bg-[#22C55E] text-black text-xs font-bold cursor-pointer">
                      <ThumbsUp className="h-4 w-4" />{t('menu.aiCorrect')}
                    </button>
                    <button type="button" onClick={() => setShowReason(true)}
                      className="flex flex-1 items-center justify-center gap-1.5 min-h-[40px] rounded-lg bg-[#2B3644] text-white text-xs font-bold cursor-pointer">
                      <ThumbsDown className="h-4 w-4" />{t('menu.aiWrong')}
                    </button>
                  </div>
                  {showReason && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(lang==='fa'?['ترتیب اشتباه است','زمان‌بندی اشتباه است','خروجی روشن نمی‌شود','استاپ کار نمی‌کند','اینترلاک ندارد']:['Wrong sequence','Wrong timing','Output never turns on','Stop does not work','Missing interlock']).map((chip)=>(
                        <button key={chip} type="button" onClick={()=>setFeedbackReason(chip)} className="min-h-[32px] rounded-full bg-[#1E2733] border border-[#2B3644] px-2.5 text-[11px] font-bold text-white cursor-pointer">{chip}</button>
                      ))}
                    </div>
                  )}
                  {showReason && (
                    <div className="mt-2 flex gap-2">
                      <input value={feedbackReason} onChange={(e) => setFeedbackReason(e.target.value)}
                        placeholder={t('menu.aiReasonPlaceholder')} dir="auto"
                        className="min-h-[40px] flex-1 rounded-lg bg-[#1E2733] border border-[#2B3644] px-2.5 text-sm text-white outline-none placeholder:text-[#7C8794]" />
                      <button type="button" onClick={() => void submitFeedback(false)}
                        className="min-h-[40px] rounded-lg bg-[#EF4444] px-3 text-xs font-bold text-white cursor-pointer">{t('menu.aiSubmitFeedback')}</button>
                    </div>
                  )}
                </div>
              )}
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => openVersion(currentVersion)}
                  className="flex flex-1 items-center justify-center gap-2 min-h-[46px] px-4 whitespace-nowrap rounded-xl bg-[#22C55E] text-black font-bold text-sm cursor-pointer transition-transform active:scale-[0.98]">
                  <CircuitBoard className="h-4 w-4 shrink-0" />{t('menu.aiOpenEditor')}
                </button>
                <button type="button" onClick={newChat} aria-label={t('menu.aiNewChat')} title={t('menu.aiNewChat')}
                  className="flex min-h-[46px] min-w-[46px] items-center justify-center rounded-xl bg-[#2B3644] text-white cursor-pointer">
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>
            </AiRow>
          )}
        </div>
      </div>

      {/* Input bar */}
      <div className="shrink-0 border-t border-[#2B3644] bg-[#19212C] px-3 pt-2 pb-2">
        <div className="mx-auto w-full max-w-2xl">
          {currentVersion && (
            <div className="mb-1.5 flex items-center justify-center gap-1.5">
              <button type="button" onClick={() => setChatMode('chat')}
                className={`min-h-[30px] rounded-full border px-3 text-[11px] font-bold cursor-pointer transition-colors ${chatMode === 'chat' ? 'bg-[#22C55E] border-[#22C55E] text-black' : 'bg-[#1E2733] border-[#2B3644] text-[#A7B0BC]'}`}>
                {lang === 'fa' ? 'گفت‌وگو (رایگان)' : 'Chat (free)'}
              </button>
              <button type="button" onClick={() => setChatMode('modify')}
                className={`min-h-[30px] rounded-full border px-3 text-[11px] font-bold cursor-pointer transition-colors ${chatMode === 'modify' ? 'bg-[#22C55E] border-[#22C55E] text-black' : 'bg-[#1E2733] border-[#2B3644] text-[#A7B0BC]'}`}>
                {lang === 'fa' ? 'اصلاح مدار' : 'Modify circuit'}
              </button>
            </div>
          )}
          <div className="flex items-end gap-2 rounded-3xl bg-[#131922] border border-[#2B3644] p-1.5 transition-colors focus-within:border-[#22C55E]">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => { setInput(e.target.value); try { window.localStorage.setItem(varaDraftKey(username), e.target.value); } catch { /* ignore */ } }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              placeholder={currentVersion
                ? (chatMode === 'chat'
                  ? (lang === 'fa' ? 'سؤال یا گفت‌وگو دربارهٔ این مدار PLC… (رایگان)' : 'Ask or discuss about this PLC circuit… (free)')
                  : t('menu.aiRevisionPlaceholder'))
                : t(phase === 'discuss' ? 'menu.aiDiscussPlaceholder' : 'menu.aiPlaceholder')}
              dir="auto"
              rows={1}
              disabled={phase === 'building' || phase === 'thinking'}
              className="max-h-28 min-h-[40px] flex-1 resize-none bg-transparent px-3 py-2 text-sm leading-6 text-white outline-none placeholder:text-[#7C8794] disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => send(input)}
              disabled={!input.trim() || phase === 'building' || phase === 'thinking'}
              aria-label={t('menu.aiSend')}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#22C55E] text-black cursor-pointer transition-all hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:cursor-default"
            >
              <ArrowUp className="h-5 w-5" />
            </button>
          </div>
          <p className="pt-1.5 text-center text-[11px] text-[#7C8794]">
            {quota?.unlimited
              ? t('menu.aiUnlimited')
              : quota
                ? t('menu.aiRemaining', { remaining: quota.remaining ?? 0, limit: quota.limit ?? 0 })
                : t('menu.aiQuotaHint')}
          </p>
        </div>
      </div>
    </div>
  );
};
