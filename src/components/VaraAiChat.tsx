import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, CheckCircle2, CircuitBoard, MessageSquarePlus, RotateCcw, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import {
  AI_BREAKDOWN_HINTS,
  AI_CATEGORY_LABELS,
  breakdownAiCategories,
  classifyAiRequest,
  relevantAiCategories,
  processAiQuestions,
  type AiCategory,
  type AiConstraints,
} from '../engine/aiConstraints';
import varaEmblem from '../assets/vara-emblem.png';

interface VaraAiChatProps {
  username: string;
  onAiCircuit: (
    prompt: string,
    constraints?: AiConstraints,
    context?: any,
    requestId?: string,
  ) => Promise<{ ok: boolean; error?: string; circuit?: any; explanation?: string; scenario?: string; suggestions?: string[]; answer?: string; brief?: string; ready?: boolean; kind?: string; provider?: string; requestHash?: string; remaining?: number | null; limit?: number | null; unlimited?: boolean }>;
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
  kind?: 'done' | 'revisionDone' | 'error' | 'notCircuit' | 'ambiguous' | 'answer';
  version?: number;
};
type CircuitVersion = { id: string; version: number; createdAt: number; circuit: any; explanation?: string; provider?: string; requestHash?: string; feedback?: 'correct' | 'wrong' };
type StoredChat = {
  v: 1;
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
  ready?: boolean;
  showForm?: boolean;
};
const emptyStored = (): StoredChat => ({
  v: 1, messages: [], versions: [], currentVersionId: null, originalPrompt: '',
  lastConstraints: null, quota: null, input: '', prompt: '', phase: 'idle',
  forbidden: [], ranges: {}, netMode: 'any', netMax: '', style: 'auto', brief: '', ready: false, showForm: false,
});
function loadStored(username: string): StoredChat {
  try {
    const raw = window.localStorage.getItem('vara-ai-chat-v1:' + username);
    if (!raw) return emptyStored();
    const d = JSON.parse(raw);
    if (!d || d.v !== 1 || !Array.isArray(d.messages) || !Array.isArray(d.versions)) return emptyStored();
    const base = { ...emptyStored(), ...d } as StoredChat;
    base.messages = base.messages.slice(-60);
    base.versions = base.versions.filter((x) => x?.circuit?.networks).slice(-20);
    if (!base.versions.some((x) => x.id === base.currentVersionId)) {
      base.currentVersionId = base.versions[base.versions.length - 1]?.id ?? null;
    }
    if (base.phase === 'building' || base.phase === 'thinking') base.phase = base.currentVersionId ? 'done' : base.prompt ? 'discuss' : 'idle';
    return base;
  } catch { return emptyStored(); }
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

export const VaraAiChat: React.FC<VaraAiChatProps> = ({ username, onAiCircuit, onAiFeedback, onLoadCircuit, onOpenEditor }) => {
  const { t, lang } = useI18n();
  const [initial] = useState<StoredChat>(() => loadStored(username));
  const [phase, setPhase] = useState<Phase>(initial.phase);
  const [input, setInput] = useState(initial.input);
  const [prompt, setPrompt] = useState(initial.prompt);
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState<{ remaining: number | null; limit: number | null; unlimited?: boolean } | null>(initial.quota);
  const [forbidden, setForbidden] = useState<AiCategory[]>(initial.forbidden);
  const [ranges, setRanges] = useState<Partial<Record<AiCategory, { min: string; max: string }>>>(initial.ranges);
  const [netMode, setNetMode] = useState<'minimum' | 'any'>(initial.netMode);
  const [answers, setAnswers] = useState<Record<string,string>>({});
  const [style, setStyle] = useState<'auto' | 'classic' | 'sfc'>(initial.style ?? 'auto');
  const requestIdRef = useRef<string>('');
  const nextRequestId = () => { requestIdRef.current = (globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + Math.random()); return requestIdRef.current; };
  const [netMax, setNetMax] = useState(initial.netMax);
  const [messages, setMessages] = useState<ChatMessage[]>(initial.messages);
  const [versions, setVersions] = useState<CircuitVersion[]>(initial.versions);
  const [currentVersionId, setCurrentVersionId] = useState<string | null>(initial.currentVersionId);
  const [originalPrompt, setOriginalPrompt] = useState(initial.originalPrompt);
  const [lastConstraints, setLastConstraints] = useState<AiConstraints | null>(initial.lastConstraints);
  const currentVersion = versions.find((v) => v.id === currentVersionId) ?? versions[versions.length - 1] ?? null;
  const [brief, setBrief] = useState(initial.brief ?? '');
  const [ready, setReady] = useState(initial.ready ?? false);
  const [showForm, setShowForm] = useState(initial.showForm ?? false);
  const [feedbackReason, setFeedbackReason] = useState('');
  const [showReason, setShowReason] = useState(false);
  const submitFeedback = async (positive: boolean) => {
    if (!currentVersion || !onAiFeedback) return;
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
        v: 1, messages: messages.slice(-60), versions: versions.slice(-20),
        currentVersionId, originalPrompt, lastConstraints, quota, input, prompt,
        phase, forbidden, ranges, netMode, netMax, style, brief, ready, showForm,
      };
      window.localStorage.setItem('vara-ai-chat-v1:' + username, JSON.stringify(data));
    } catch { /* storage full/unavailable: chat still works in memory */ }
  }, [username, messages, versions, currentVersionId, originalPrompt, lastConstraints, quota, input, prompt, phase, forbidden, ranges, netMode, netMax, style, brief, ready, showForm]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const breakdown = breakdownAiCategories(prompt);
  const relevant = relevantAiCategories(prompt).filter((c) => !breakdown.includes(c));
  const scrollToEnd = () => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };
  useEffect(scrollToEnd, [phase, error, messages, versions]);

  const appendMessage = (m: Omit<ChatMessage, 'id'>) =>
    setMessages((prev) => [...prev, { ...m, id: uid() }].slice(-60));

  const revise = async (value: string, history: ChatMessage[]) => {
    if (!currentVersion) return;
    setPhase('building');
    setError(null);
    const context = {
      mode: 'revision',
      currentCircuit: currentVersion.circuit,
      originalPrompt: originalPrompt || history.find((m) => m.role === 'user')?.text || '',
      history: history.slice(-12).map((m) => ({
        role: m.role,
        text: m.text ?? (m.kind === 'done' ? 'Circuit version ' + (m.version ?? '') + ' built.' : m.kind === 'revisionDone' ? 'Corrected version ' + (m.version ?? '') + ' built.' : ''),
      })).filter((m) => m.text),
    };
    const r = await onAiCircuit(value, lastConstraints ?? undefined, context, nextRequestId());
    if (r.unlimited || (r.remaining != null && r.limit != null)) setQuota({ remaining: r.remaining ?? null, limit: r.limit ?? null, unlimited: r.unlimited });
    if (r.ok && r.answer && !r.circuit) {
      // Question about the existing circuit: answer only, no new version,
      // no circuit quota consumed.
      if (r.brief) setBrief(r.brief);
      appendMessage({ role: 'assistant', kind: 'answer', text: r.answer });
      setPhase('done');
      return;
    }
    if (!r.ok || !r.circuit) {
      const msg = r.error ?? t('menu.aiError');
      setError(msg);
      appendMessage({ role: 'assistant', kind: 'error', text: msg + ((r as any).suggestions?.length ? '\n\n' + (lang==='fa'?'پیشنهادها:':'Suggestions:') + '\n• ' + (r as any).suggestions.join('\n• ') : '') });
      setPhase('error');
      return;
    }
    const nextVersion = (versions[versions.length - 1]?.version ?? 0) + 1;
    const entry: CircuitVersion = { id: uid(), version: nextVersion, createdAt: Date.now(), circuit: r.circuit, explanation: r.explanation, provider: r.provider, requestHash: r.requestHash };
    setVersions((prev) => [...prev, entry].slice(-20));
    setCurrentVersionId(entry.id);
    appendMessage({ role: 'assistant', kind: 'revisionDone', version: nextVersion, text: [r.explanation, r.scenario].filter(Boolean).join('\n\n') });
    setPhase('done');
  };

  const discuss = async (value: string, history: ChatMessage[], orig: string) => {
    setPhase('thinking');
    setError(null);
    const context = {
      mode: 'discuss',
      currentCircuit: currentVersion?.circuit,
      originalPrompt: orig,
      brief,
      history: history.slice(-12).map((m) => ({ role: m.role, text: m.text ?? '' })).filter((m) => m.text),
    };
    const r = await onAiCircuit(value, undefined, context, nextRequestId());
    if (r.unlimited || (r.remaining != null && r.limit != null)) setQuota({ remaining: r.remaining ?? null, limit: r.limit ?? null, unlimited: r.unlimited });
    if (r.ok && r.answer) {
      if (r.brief) setBrief(r.brief);
      setReady(r.ready === true);
      appendMessage({ role: 'assistant', kind: 'answer', text: r.answer });
      setPhase(currentVersion ? 'done' : 'discuss');
      return;
    }
    const msg = r.error ?? t('menu.aiError');
    setError(msg);
    appendMessage({ role: 'assistant', kind: 'error', text: msg + ((r as any).suggestions?.length ? '\n\n' + (lang==='fa'?'پیشنهادها:':'Suggestions:') + '\n• ' + (r as any).suggestions.join('\n• ') : '') });
    setPhase(currentVersion ? 'done' : 'discuss');
  };

  const send = (text: string) => {
    const value = text.trim();
    if (!value || phase === 'building' || phase === 'thinking') return;
    setInput('');
    setError(null);
    const userMsg: ChatMessage = { id: uid(), role: 'user', text: value };
    const history = [...messages, userMsg].slice(-60);
    setMessages(history);
    // With a circuit in this chat, the next message is a fault/change report
    // about that same circuit (new circuit = New chat button).
    if (currentVersion) { void revise(value, history); return; }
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
    void discuss(value, history, value);
  };

  const build = async () => {
    const num = (v: string) => (v === '' ? undefined : Number(v));
    const out: AiConstraints['ranges'] = {};
    for (const cat of [...relevant, ...breakdown]) {
      const r = ranges[cat];
      if (r && (r.min !== '' || r.max !== '')) out[cat] = { min: num(r.min), max: num(r.max) };
    }
    const constraints: AiConstraints = {
      forbidden: forbidden.filter((c) => relevant.includes(c) || breakdown.includes(c)),
      ranges: out,
      networkMode: netMode,
      networkMax: num(netMax),
      style,
      process: Object.fromEntries(processAiQuestions(prompt).map(q=>[q.id, answers[q.id]??q.options[0].value])),
    };
    setPhase('building');
    setError(null);
    setLastConstraints(constraints);
    const r = await onAiCircuit(originalPrompt || prompt, constraints, { mode: 'build', originalPrompt: originalPrompt || prompt, brief, history: messages.slice(-12).map((m) => ({ role: m.role, text: m.text ?? '' })).filter((m) => m.text) }, nextRequestId());
    if (r.unlimited || (r.remaining != null && r.limit != null)) setQuota({ remaining: r.remaining ?? null, limit: r.limit ?? null, unlimited: r.unlimited });
    if (!r.ok || !r.circuit) {
      const msg = r.error ?? t('menu.aiError');
      setError(msg);
      appendMessage({ role: 'assistant', kind: 'error', text: msg + ((r as any).suggestions?.length ? '\n\n' + (lang==='fa'?'پیشنهادها:':'Suggestions:') + '\n• ' + (r as any).suggestions.join('\n• ') : '') });
      setPhase('discuss');
    } else {
      const entry: CircuitVersion = { id: uid(), version: 1, createdAt: Date.now(), circuit: r.circuit, explanation: r.explanation, provider: r.provider, requestHash: r.requestHash };
      setVersions([entry]);
      setCurrentVersionId(entry.id);
      appendMessage({ role: 'assistant', kind: 'done', version: 1, text: [r.explanation, r.scenario].filter(Boolean).join('\n\n') });
      setPhase('done');
    }
  };

  const reset = () => {
    // Back from the constraints form only; chat memory is kept.
    setPhase('idle');
    setPrompt('');
    setError(null);
    window.setTimeout(() => inputRef.current?.focus(), 50);
  };

  const newChat = () => {
    if (phase === 'building') return;
    try { window.localStorage.removeItem('vara-ai-chat-v1:' + username); } catch { /* ignore */ }
    setMessages([]); setVersions([]); setCurrentVersionId(null);
    setOriginalPrompt(''); setLastConstraints(null);
    setPhase('idle'); setPrompt(''); setInput(''); setError(null);
    setForbidden([]); setRanges({}); setNetMode('any'); setNetMax(''); setStyle('auto'); setBrief(''); setReady(false); setShowForm(false); setAnswers({});
    window.setTimeout(() => inputRef.current?.focus(), 50);
  };

  const openVersion = (v: CircuitVersion) => {
    setCurrentVersionId(v.id);
    onLoadCircuit(v.circuit);
    onOpenEditor();
  };

  const messageText = (m: ChatMessage) => {
    if (m.kind === 'done') return t('menu.aiDone', { version: m.version ?? 1 }) + (m.text ? '\n\n' + m.text : '');
    if (m.kind === 'revisionDone') return t('menu.aiRevisionDone', { version: m.version ?? '' }) + (m.text ? '\n\n' + m.text : '');
    if (m.kind === 'notCircuit') return t('menu.aiNotCircuit');
    if (m.kind === 'ambiguous') return t('menu.aiAmbiguous');
    return m.text ?? '';
  };

  const numInput = (
    value: string,
    onChange: (v: string) => void,
    label: string,
  ) => (
    <span className="flex items-center gap-1" dir="ltr">
      <label className="text-[11px] text-[#A7B0BC]">{label}</label>
      <input
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ''))}
        placeholder="—"
        className="w-14 rounded-lg bg-[#131922] border border-[#2B3644] text-white px-2 py-1.5 text-sm text-center outline-none focus:border-[#22C55E]"
      />
    </span>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Chat flow */}
      <div ref={scrollRef} className="tia-scroll min-h-0 flex-1 overflow-y-auto px-3 pt-2 pb-3">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          {(messages.length > 0 || versions.length > 0) && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#7C8794]">{t('menu.aiMemoryHint')}</span>
              <button type="button" onClick={newChat} disabled={phase === 'building' || phase === 'thinking'}
                className="flex shrink-0 items-center gap-1.5 min-h-[38px] rounded-full bg-[#1E2733] border border-[#2B3644] px-3 text-xs font-bold text-white cursor-pointer disabled:opacity-50">
                <MessageSquarePlus className="h-4 w-4" />{t('menu.aiNewChat')}
              </button>
            </div>
          )}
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
            <div key={m.id} className="vara-ai-msg flex justify-end">
              <div className="max-w-[86%] rounded-2xl rounded-ee-md bg-[#14532D] border border-[#22C55E]/40 px-3.5 py-2.5 text-sm leading-6 text-white">{m.text}</div>
            </div>
          ) : (
            <AiRow key={m.id}>
              <p className={(m.kind === 'error' ? 'text-red-300 ' : '') + 'whitespace-pre-line'}>{messageText(m)}</p>
            </AiRow>
          ))}

          {(phase === 'irrelevant' || phase === 'ambiguous') && (
            <div className="vara-ai-msg flex flex-wrap gap-2 ps-10">
              {[t('menu.aiExample1'), t('menu.aiExample2'), t('menu.aiExample3')].map((ex) => (
                <button key={ex} type="button" onClick={() => send(ex)} className="min-h-[40px] rounded-full bg-[#1E2733] border border-[#2B3644] px-3.5 text-[13px] text-[#E8EAED] cursor-pointer transition-colors hover:border-[#22C55E] hover:text-white active:bg-[#2B3644]">{ex}</button>
              ))}
            </div>
          )}

          {!currentVersion && phase === 'discuss' && prompt && (
            <AiRow>
              <p className="mb-2">{ready ? t('menu.aiReadyBuild') : t('menu.aiQuotaHint')}</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowForm((v) => !v)} className="min-h-[46px] px-4 rounded-xl bg-[#2B3644] text-white font-bold text-sm cursor-pointer">{t('menu.aiShowOptions')}</button>
                <button type="button" onClick={build} className="flex-1 min-h-[46px] rounded-xl bg-[#22C55E] text-black font-bold text-sm cursor-pointer transition-transform active:scale-[0.98]">{t('menu.aiBuild')}</button>
              </div>
            </AiRow>
          )}
          {!currentVersion && (showForm && (phase === 'discuss' || phase === 'constraints') || phase === 'building') && (
            <AiRow>
              <p className="mb-2">
                <StreamText text={t('menu.aiAskConstraints')} onTick={scrollToEnd} />
              </p>
              <div className="space-y-2">
                {processAiQuestions(prompt).map((q) => (
                  <div key={q.id} className="rounded-xl bg-[#131922] border border-[#2B3644] p-2.5 space-y-2">
                    <span className="text-[13px] font-semibold text-white">{lang==='fa'?q.fa:q.en}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {q.options.map((o)=>(
                        <button key={o.value} type="button" disabled={phase==='building'} onClick={()=>setAnswers(prev=>({...prev,[q.id]:o.value}))}
                          className={`px-2.5 min-h-[34px] rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 ${(answers[q.id]??q.options[0].value)===o.value?'bg-[#22C55E] text-black':'bg-[#2B3644] text-white'}`}>{lang==='fa'?o.fa:o.en}</button>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="rounded-xl bg-[#131922] border border-[#2B3644] p-2.5 space-y-2">
                  <span className="text-[13px] font-semibold text-white">{t('menu.aiNetworks')}</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={phase === 'building'}
                      onClick={() => setNetMode('minimum')}
                      className={`px-2.5 min-h-[34px] rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 ${netMode === 'minimum' ? 'bg-[#22C55E] text-black' : 'bg-[#2B3644] text-white'}`}
                    >
                      {t('menu.aiNetMinimum')}
                    </button>
                    <button
                      type="button"
                      disabled={phase === 'building'}
                      onClick={() => setNetMode('any')}
                      className={`px-2.5 min-h-[34px] rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 ${netMode === 'any' ? 'bg-[#22C55E] text-black' : 'bg-[#2B3644] text-white'}`}
                    >
                      {t('menu.aiNetAny')}
                    </button>
                    {numInput(netMax, setNetMax, t('menu.aiMax'))}
                  </div>
                </div>
                <div className="rounded-xl bg-[#131922] border border-[#2B3644] p-2.5 space-y-2">
                  <span className="text-[13px] font-semibold text-white">{t('menu.aiStyle')}</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['auto', 'classic', 'sfc'] as const).map((st) => (
                      <button key={st} type="button" disabled={phase === 'building'} onClick={() => setStyle(st)}
                        className={`px-2.5 min-h-[34px] rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50 ${style === st ? 'bg-[#22C55E] text-black' : 'bg-[#2B3644] text-white'}`}>
                        {t(st === 'auto' ? 'menu.aiStyleAuto' : st === 'classic' ? 'menu.aiStyleClassic' : 'menu.aiStyleSfc')}
                      </button>
                    ))}
                  </div>
                </div>
                {phase !== 'building' && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={reset}
                      className="min-h-[46px] px-4 rounded-xl bg-[#2B3644] text-white font-bold text-sm cursor-pointer"
                    >
                      {t('menu.aiBack')}
                    </button>
                    <button
                      type="button"
                      onClick={build}
                      className="flex-1 min-h-[46px] rounded-xl bg-[#22C55E] text-black font-bold text-sm cursor-pointer transition-transform active:scale-[0.98]"
                    >
                      {t('menu.aiBuild')}
                    </button>
                  </div>
                )}
              </div>
            </AiRow>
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

          {currentVersion && phase !== 'building' && (
            <AiRow>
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
                  className="flex flex-1 items-center justify-center gap-2 min-h-[46px] rounded-xl bg-[#22C55E] text-black font-bold text-sm cursor-pointer transition-transform active:scale-[0.98]">
                  <CircuitBoard className="h-4 w-4" />{t('menu.aiOpenEditor')}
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
          <div className="flex items-end gap-2 rounded-3xl bg-[#131922] border border-[#2B3644] p-1.5 transition-colors focus-within:border-[#22C55E]">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send(input);
                }
              }}
              placeholder={t(currentVersion ? 'menu.aiRevisionPlaceholder' : phase === 'discuss' ? 'menu.aiDiscussPlaceholder' : 'menu.aiPlaceholder')}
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
