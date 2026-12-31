import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Copy,
  Gauge,
  Hash,
  Keyboard,
  Lightbulb,
  Pencil,
  Play,
  Plus,
  ToggleLeft,
  Trash2,
  Type,
  X,
  LayoutGrid,
} from 'lucide-react';
import {
  HMI_GRID_COLS,
  createHmiElement,
  elementText,
  newHmiId,
  normalizeTag,
  parseTag,
  screenName,
  type HmiElement,
  type HmiElementKind,
  type HmiLang,
  type HmiProject,
} from './hmiTypes';
import {
  changeHmiElementKind,
  compactHmiLayout,
  deleteHmiElement,
  duplicateHmiElement,
  renameHmiElement,
  restoreHmiElement,
  updateHmiElement,
} from './hmiEditOps';
import {
  HMI_COLOR_PRESETS,
  L,
  clampNum,
  formatNum,
  fractionOf,
  hmiBtnStyle,
  hmiCardStyle,
  hmiColors,
  hmiInputStyle,
  hmiLabelStyle,
  tagBool,
  tagNum,
} from './hmiUtils';
import { BACK_PRIORITY, useBackLayer } from '../utils/backStack';

export interface HmiScreenViewProps {
  lang: HmiLang;
  hmi: HmiProject;
  onChange: (h: HmiProject) => void;
  tagValues: Record<string, number | boolean>;
  onTagWrite: (tag: string, value: number | boolean) => void;
  isRunning: boolean;
  onAutoGenerate?: () => void;
  /** PLC symbol names (address → name) for tag picker suggestions. */
  symbols?: Record<string, string>;
}

const ROW_H = 36;
const GAP = 6;

const PALETTE: { kind: HmiElementKind; fa: string; en: string; Icon: React.ElementType }[] = [
  { kind: 'pushbutton', fa: 'دکمه فشاری', en: 'Pushbutton', Icon: Circle },
  { kind: 'lamp', fa: 'چراغ', en: 'Lamp', Icon: Lightbulb },
  { kind: 'selector', fa: 'سلکتور', en: 'Selector', Icon: ToggleLeft },
  { kind: 'numericDisplay', fa: 'نمایش عدد', en: 'Num. display', Icon: Hash },
  { kind: 'numericInput', fa: 'ورودی عدد', en: 'Num. input', Icon: Keyboard },
  { kind: 'barGraph', fa: 'میله‌ای', en: 'Bar graph', Icon: BarChart3 },
  { kind: 'gauge', fa: 'گیج', en: 'Gauge', Icon: Gauge },
  { kind: 'label', fa: 'برچسب', en: 'Label', Icon: Type },
  { kind: 'navButton', fa: 'دکمه صفحه', en: 'Nav button', Icon: ArrowRight },
];

const NUMERIC_KINDS: HmiElementKind[] = ['numericDisplay', 'numericInput', 'barGraph', 'gauge'];
const TAGGED_KINDS: HmiElementKind[] = [
  'pushbutton',
  'lamp',
  'selector',
  'numericDisplay',
  'numericInput',
  'barGraph',
  'gauge',
];

// ─── Small numeric input (runtime) ───────────────────────────────────────────

const NumericInputField: React.FC<{
  el: HmiElement;
  lang: HmiLang;
  value: number;
  onWrite: (v: number) => void;
}> = ({ el, lang, value, onWrite }) => {
  const [draft, setDraft] = useState('');
  const confirm = () => {
    const v = parseFloat(draft.replace(',', '.'));
    if (Number.isFinite(v)) {
      onWrite(clampNum(v, el.min, el.max));
      setDraft('');
    }
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, justifyContent: 'center' }}>
        <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 22, fontWeight: 700 }}>
          {formatNum(value)}
        </span>
        {el.unit ? <span style={{ fontSize: 11, color: hmiColors.muted }}>{el.unit}</span> : null}
      </div>
      <div style={{ display: 'flex', gap: 4 }} dir="ltr">
        <input
          style={{ ...hmiInputStyle, textAlign: 'center', padding: '4px 6px' }}
          inputMode="decimal"
          value={draft}
          placeholder={L(lang, 'مقدار جدید', 'New value')}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') confirm();
          }}
        />
        <button
          type="button"
          onClick={confirm}
          style={{ ...hmiBtnStyle, background: hmiColors.accent, borderColor: hmiColors.accent, color: '#fff', padding: '4px 12px' }}
        >
          OK
        </button>
      </div>
    </div>
  );
};

// ─── Gauge (SVG semicircle) ──────────────────────────────────────────────────

const GaugeSvg: React.FC<{ frac: number; color: string }> = ({ frac, color }) => {
  const r = 40;
  const arcLen = Math.PI * r;
  const angle = -90 + frac * 180;
  const rad = ((angle - 90) * Math.PI) / 180;
  const nx = 50 + 32 * Math.cos(rad);
  const ny = 50 + 32 * Math.sin(rad);
  return (
    <svg viewBox="0 0 100 56" style={{ width: '100%', maxHeight: 92 }} aria-hidden>
      <path d={`M ${50 - r} 50 A ${r} ${r} 0 0 1 ${50 + r} 50`} fill="none" stroke={hmiColors.button} strokeWidth={9} strokeLinecap="round" />
      <path
        d={`M ${50 - r} 50 A ${r} ${r} 0 0 1 ${50 + r} 50`}
        fill="none"
        stroke={color}
        strokeWidth={9}
        strokeLinecap="round"
        strokeDasharray={`${frac * arcLen} ${arcLen}`}
        style={{ transition: 'stroke-dasharray 200ms linear' }}
      />
      <line x1={50} y1={50} x2={nx} y2={ny} stroke={hmiColors.text} strokeWidth={2.5} strokeLinecap="round" style={{ transition: 'all 200ms linear' }} />
      <circle cx={50} cy={50} r={4} fill={hmiColors.text} />
    </svg>
  );
};

// ─── One element ─────────────────────────────────────────────────────────────

interface ElementViewProps {
  el: HmiElement;
  lang: HmiLang;
  runtime: boolean;
  selected: boolean;
  tagValues: Record<string, number | boolean>;
  onTagWrite: (tag: string, value: number | boolean) => void;
  onNavigate: (screenId: string) => void;
  onPointerDown?: (e: React.PointerEvent, el: HmiElement) => void;
  onPointerMove?: (e: React.PointerEvent) => void;
  onPointerUp?: (e: React.PointerEvent) => void;
}

const ElementView: React.FC<ElementViewProps> = ({
  el,
  lang,
  runtime,
  selected,
  tagValues,
  onTagWrite,
  onNavigate,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}) => {
  const text = elementText(el, lang);
  const on = tagBool(tagValues, el.tag);
  const num = tagNum(tagValues, el.tag);
  const colorOn = el.colorOn || hmiColors.run;
  const write = (v: number | boolean) => {
    if (el.tag) onTagWrite(normalizeTag(el.tag), v);
  };

  const caption = (
    <div style={{ fontSize: 12, fontWeight: 600, textAlign: 'center', lineHeight: 1.25, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }} dir="auto">
      {text}
    </div>
  );

  let body: React.ReactNode = null;

  switch (el.kind) {
    case 'label':
      body = (
        <div style={{ fontSize: 14, fontWeight: 700, textAlign: 'center', width: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} dir="auto">
          {text}
        </div>
      );
      break;

    case 'pushbutton': {
      const pressed = on;
      const handlers = runtime
        ? el.momentary
          ? {
              onPointerDown: (e: React.PointerEvent) => {
                e.preventDefault();
                write(true);
              },
              onPointerUp: () => write(false),
              onPointerLeave: () => {
                if (pressed) write(false);
              },
              onPointerCancel: () => write(false),
              onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
            }
          : { onClick: () => write(!on) }
        : {};
      body = (
        <button
          type="button"
          {...handlers}
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 12,
            border: `2px solid ${pressed ? colorOn : hmiColors.border}`,
            background: pressed ? colorOn : hmiColors.button,
            color: pressed ? '#0B1F12' : hmiColors.text,
            fontSize: 14,
            fontWeight: 700,
            padding: '4px 6px',
            overflow: 'hidden',
            overflowWrap: 'anywhere',
            cursor: runtime ? 'pointer' : 'inherit',
            touchAction: 'none',
            boxShadow: pressed ? `0 0 14px ${colorOn}66` : 'inset 0 -3px 0 rgba(0,0,0,0.35)',
            transition: 'background 80ms, box-shadow 80ms',
          }}
          dir="auto"
        >
          {text}
          {!runtime && el.tag ? (
            <div style={{ fontSize: 10, fontWeight: 500, opacity: 0.75, fontFamily: 'var(--font-mono, monospace)' }} dir="ltr">
              {el.momentary ? 'MOM' : 'TGL'}
            </div>
          ) : null}
        </button>
      );
      break;
    }

    case 'lamp':
      body = (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, justifyContent: 'center', height: '100%' }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              background: on ? colorOn : hmiColors.button,
              border: `2px solid ${on ? colorOn : hmiColors.border}`,
              boxShadow: on ? `0 0 18px ${colorOn}` : 'inset 0 2px 6px rgba(0,0,0,0.5)',
              transition: 'all 120ms',
            }}
          />
          {caption}
        </div>
      );
      break;

    case 'selector':
      body = (
        <button
          type="button"
          onClick={runtime ? () => write(!on) : undefined}
          style={{
            width: '100%',
            height: '100%',
            background: 'transparent',
            border: 'none',
            color: hmiColors.text,
            cursor: runtime ? 'pointer' : 'inherit',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          {caption}
          <div
            dir="ltr"
            style={{
              width: 64,
              height: 30,
              borderRadius: 15,
              background: on ? colorOn : hmiColors.button,
              border: `1px solid ${hmiColors.border}`,
              position: 'relative',
              transition: 'background 150ms',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: 3,
                left: on ? 36 : 3,
                width: 22,
                height: 22,
                borderRadius: '50%',
                background: '#E8EAED',
                transition: 'left 150ms',
              }}
            />
          </div>
          <div style={{ fontSize: 11, fontWeight: 700, color: on ? colorOn : hmiColors.muted }} dir="ltr">
            {on ? 'ON' : 'OFF'}
          </div>
        </button>
      );
      break;

    case 'numericDisplay':
      body = (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, height: '100%', width: '100%' }}>
          {caption}
          <div
            dir="ltr"
            style={{
              background: '#10151D',
              border: `1px solid ${hmiColors.border}`,
              borderRadius: 8,
              padding: '4px 14px',
              fontFamily: 'var(--font-mono, monospace)',
              fontSize: 24,
              fontWeight: 700,
              color: hmiColors.run,
              minWidth: 96,
              textAlign: 'center',
            }}
          >
            {formatNum(num)}
            {el.unit ? <span style={{ fontSize: 12, color: hmiColors.muted, marginLeft: 6 }}>{el.unit}</span> : null}
          </div>
        </div>
      );
      break;

    case 'numericInput':
      body = (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, height: '100%', width: '100%', padding: '0 6px' }}>
          {caption}
          {runtime ? (
            <NumericInputField el={el} lang={lang} value={num} onWrite={(v) => write(v)} />
          ) : (
            <div dir="ltr" style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 20, fontWeight: 700 }}>
              {formatNum(num)} {el.unit || ''}
            </div>
          )}
        </div>
      );
      break;

    case 'barGraph': {
      const frac = fractionOf(num, el.min, el.max);
      body = (
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 5, height: '100%', width: '100%', padding: '0 8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            {caption}
            <span dir="ltr" style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 14, fontWeight: 700 }}>
              {formatNum(num)} {el.unit || ''}
            </span>
          </div>
          <div dir="ltr" style={{ height: 18, borderRadius: 6, background: '#10151D', border: `1px solid ${hmiColors.border}`, overflow: 'hidden' }}>
            <div
              style={{
                width: `${frac * 100}%`,
                height: '100%',
                background: `linear-gradient(90deg, ${hmiColors.steel}, ${colorOn})`,
                transition: 'width 200ms linear',
              }}
            />
          </div>
          <div dir="ltr" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: hmiColors.muted }}>
            <span>{formatNum(el.min ?? 0)}</span>
            <span>{formatNum(el.max ?? 100)}</span>
          </div>
        </div>
      );
      break;
    }

    case 'gauge': {
      const frac = fractionOf(num, el.min, el.max);
      body = (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', width: '100%', padding: '2px 8px' }}>
          {caption}
          <GaugeSvg frac={frac} color={colorOn} />
          <div dir="ltr" style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 16, fontWeight: 700, marginTop: -8 }}>
            {formatNum(num)} <span style={{ fontSize: 11, color: hmiColors.muted }}>{el.unit || ''}</span>
          </div>
          <div dir="ltr" style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: 10, color: hmiColors.muted }}>
            <span>{formatNum(el.min ?? 0)}</span>
            <span>{formatNum(el.max ?? 100)}</span>
          </div>
        </div>
      );
      break;
    }

    case 'navButton':
      body = (
        <button
          type="button"
          onClick={runtime && el.targetScreenId ? () => onNavigate(el.targetScreenId as string) : undefined}
          style={{
            width: '100%',
            height: '100%',
            borderRadius: 12,
            border: `1px solid ${hmiColors.accent}`,
            background: 'rgba(59,130,246,0.14)',
            color: hmiColors.text,
            fontSize: 14,
            fontWeight: 700,
            cursor: runtime ? 'pointer' : 'inherit',
          }}
          dir="auto"
        >
          {text}
        </button>
      );
      break;
  }

  return (
    <div
      onPointerDown={!runtime ? (e) => onPointerDown?.(e, el) : undefined}
      onPointerMove={!runtime ? onPointerMove : undefined}
      onPointerUp={!runtime ? onPointerUp : undefined}
      onPointerCancel={!runtime ? onPointerUp : undefined}
      style={{
        gridColumn: `${el.x + 1} / span ${el.w}`,
        gridRow: `${el.y + 1} / span ${el.h}`,
        position: 'relative',
        background: el.kind === 'label' ? 'transparent' : hmiColors.card,
        border: el.kind === 'label' ? '1px dashed transparent' : `1px solid ${hmiColors.border}`,
        borderRadius: 12,
        padding: 6,
        overflow: 'hidden',
        outline: selected && !runtime ? `2px solid ${hmiColors.accent}` : 'none',
        outlineOffset: -2,
        cursor: runtime ? 'default' : 'grab',
        touchAction: runtime ? 'auto' : 'none',
        userSelect: 'none',
      }}
    >
      <div style={{ width: '100%', height: '100%', pointerEvents: runtime ? 'auto' : 'none' }}>{body}</div>
      {!runtime && el.tag ? (
        <span
          dir="ltr"
          style={{
            position: 'absolute',
            top: 3,
            insetInlineEnd: 5,
            fontSize: 9,
            fontFamily: 'var(--font-mono, monospace)',
            color: hmiColors.muted,
            background: 'rgba(0,0,0,0.35)',
            borderRadius: 4,
            padding: '1px 4px',
            pointerEvents: 'none',
          }}
        >
          {normalizeTag(el.tag)}
        </span>
      ) : null}
    </div>
  );
};

// ─── Inspector stepper ───────────────────────────────────────────────────────

const Stepper: React.FC<{
  label: string;
  value: number;
  onChange: (v: number) => void;
}> = ({ label, value, onChange }) => (
  <div>
    <span style={hmiLabelStyle}>{label}</span>
    <div dir="ltr" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <button type="button" style={{ ...hmiBtnStyle, padding: '4px 8px' }} onClick={() => onChange(value - 1)}>
        −
      </button>
      <span style={{ minWidth: 26, textAlign: 'center', fontFamily: 'var(--font-mono, monospace)', fontSize: 13 }}>{value}</span>
      <button type="button" style={{ ...hmiBtnStyle, padding: '4px 8px' }} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  </div>
);

// ─── Main component ──────────────────────────────────────────────────────────

export const HmiScreenView: React.FC<HmiScreenViewProps> = ({
  lang,
  hmi,
  onChange,
  tagValues,
  onTagWrite,
  isRunning,
  onAutoGenerate,
  symbols,
}) => {
  const [mode, setMode] = useState<'edit' | 'runtime'>('edit');
  const [activeScreenId, setActiveScreenId] = useState<string>(hmi.screens[0]?.id ?? '');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  useBackLayer(sheetOpen, () => setSheetOpen(false), BACK_PRIORITY.hmiSheet);
  useBackLayer(mode === 'runtime', () => setMode('edit'), BACK_PRIORITY.hmiRuntime);
  const [undoDelete, setUndoDelete] = useState<{ el: HmiElement; index: number; screenId: string } | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const hmiRef = useRef(hmi);
  hmiRef.current = hmi;
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    cellW: number;
    moved: boolean;
  } | null>(null);

  const screen = hmi.screens.find((s) => s.id === activeScreenId) ?? hmi.screens[0];
  const selected = screen?.elements.find((e) => e.id === selectedId) ?? null;

  useEffect(() => {
    if (screen && screen.id !== activeScreenId) setActiveScreenId(screen.id);
  }, [screen, activeScreenId]);

  // ── project mutation helpers (always build a fresh object) ──
  const updateScreen = (screenId: string, patch: Partial<(typeof hmi.screens)[number]>) => {
    onChange({
      ...hmiRef.current,
      screens: hmiRef.current.screens.map((s) => (s.id === screenId ? { ...s, ...patch } : s)),
    });
  };

  const updateElement = (id: string, patch: Partial<HmiElement>) => {
    if (!screen) return;
    onChange(updateHmiElement(hmiRef.current, screen.id, id, patch));
  };

  const addElement = (kind: HmiElementKind) => {
    if (!screen) return;
    const bottom = screen.elements.reduce((m, e) => Math.max(m, e.y + e.h), 0);
    const el = createHmiElement(kind, 0, bottom);
    if (kind === 'navButton') {
      const other = hmi.screens.find((s) => s.id !== screen.id);
      if (other) el.targetScreenId = other.id;
    }
    updateScreen(screen.id, { elements: [...screen.elements, el] });
    setSelectedId(el.id);
  };

  const deleteElement = (id: string) => {
    if (!screen) return;
    const res = deleteHmiElement(hmiRef.current, screen.id, id);
    onChange(res.hmi);
    if (res.removed) setUndoDelete({ el: res.removed, index: res.index, screenId: screen.id });
    setSelectedId(null);
    setSheetOpen(false);
  };

  const duplicateElement = (el: HmiElement) => {
    if (!screen) return;
    const res = duplicateHmiElement(hmiRef.current, screen.id, el.id);
    onChange(res.hmi);
    if (res.copyId) setSelectedId(res.copyId);
  };

  const addScreen = () => {
    const n = hmi.screens.length + 1;
    const s = {
      id: newHmiId('scr'),
      nameFa: `صفحه ${n}`,
      nameEn: `Screen ${n}`,
      elements: [createHmiElement('label', 0, 0)],
    };
    s.elements[0] = { ...s.elements[0], w: 12, textFa: s.nameFa, textEn: s.nameEn };
    onChange({ ...hmi, screens: [...hmi.screens, s] });
    setActiveScreenId(s.id);
    setSelectedId(null);
  };

  const deleteScreen = () => {
    if (!screen || hmi.screens.length <= 1) return;
    const rest = hmi.screens.filter((s) => s.id !== screen.id);
    onChange({ ...hmi, screens: rest });
    setActiveScreenId(rest[0].id);
    setSelectedId(null);
  };

  // ── drag to move (edit mode) ──
  const handlePointerDown = (e: React.PointerEvent, el: HmiElement) => {
    setSelectedId(el.id);
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = {
      id: el.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: el.x,
      origY: el.y,
      cellW: rect.width / HMI_GRID_COLS,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !screen) return;
    if (Math.abs(e.clientX - d.startX) > 8 || Math.abs(e.clientY - d.startY) > 8) d.moved = true;
    if (!d.moved) return;
    const dx = Math.round((e.clientX - d.startX) / d.cellW);
    const dy = Math.round((e.clientY - d.startY) / (ROW_H + GAP));
    const cur = screen.elements.find((x) => x.id === d.id);
    if (!cur) return;
    const nx = d.origX + dx;
    const ny = Math.max(0, d.origY + dy);
    if (nx !== cur.x || ny !== cur.y) updateElement(d.id, { x: nx, y: ny });
  };

  const handlePointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    // A tap (no drag) selects and opens the properties sheet; a drag only moves.
    if (d && !d.moved) {
      setSelectedId(d.id);
      setSheetOpen(true);
    }
  };

  if (!screen) {
    return (
      <div dir={lang === 'fa' ? 'rtl' : 'ltr'} style={{ padding: 16, color: hmiColors.muted }}>
        {L(lang, 'صفحه‌ای وجود ندارد.', 'No screens.')}
      </div>
    );
  }

  const rows = Math.max(6, screen.elements.reduce((m, e) => Math.max(m, e.y + e.h), 0) + 1);

  const canvas = (runtime: boolean) => (
    <div
      ref={runtime ? undefined : canvasRef}
      dir="ltr"
      onPointerDown={!runtime ? (e) => {
        if (e.target === e.currentTarget) setSelectedId(null);
      } : undefined}
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${HMI_GRID_COLS}, 1fr)`,
        gridAutoRows: `${ROW_H}px`,
        gap: GAP,
        minHeight: rows * (ROW_H + GAP),
        background: hmiColors.bar,
        backgroundImage: runtime
          ? 'none'
          : `linear-gradient(to right, ${hmiColors.border}33 1px, transparent 1px), linear-gradient(to bottom, ${hmiColors.border}33 1px, transparent 1px)`,
        backgroundSize: `calc(100% / ${HMI_GRID_COLS}) ${ROW_H + GAP}px`,
        border: `1px solid ${hmiColors.border}`,
        borderRadius: 12,
        padding: GAP,
      }}
    >
      {screen.elements.map((el) => (
        <ElementView
          key={el.id}
          el={el}
          lang={lang}
          runtime={runtime}
          selected={el.id === selectedId}
          tagValues={tagValues}
          onTagWrite={onTagWrite}
          onNavigate={(id) => {
            setActiveScreenId(id);
            setSelectedId(null);
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        />
      ))}
    </div>
  );

  const screenTabs = (runtime: boolean) => (
    <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
      {hmi.screens.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => {
            setActiveScreenId(s.id);
            setSelectedId(null);
          }}
          style={{
            ...hmiBtnStyle,
            background: s.id === screen.id ? hmiColors.accent : hmiColors.button,
            borderColor: s.id === screen.id ? hmiColors.accent : hmiColors.border,
            color: s.id === screen.id ? '#fff' : hmiColors.text,
            fontWeight: s.id === screen.id ? 700 : 500,
          }}
        >
          {screenName(s, lang)}
        </button>
      ))}
      {!runtime && (
        <button type="button" onClick={addScreen} style={hmiBtnStyle} title={L(lang, 'صفحه جدید', 'New screen')}>
          <Plus size={15} /> {L(lang, 'صفحه', 'Screen')}
        </button>
      )}
    </div>
  );

  const runningBadge = (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        fontSize: 12,
        fontWeight: 700,
        color: isRunning ? hmiColors.run : hmiColors.muted,
      }}
      dir="ltr"
    >
      <span
        style={{
          width: 9,
          height: 9,
          borderRadius: '50%',
          background: isRunning ? hmiColors.run : hmiColors.steel,
          boxShadow: isRunning ? `0 0 8px ${hmiColors.run}` : 'none',
        }}
      />
      {isRunning ? 'RUN' : 'STOP'}
    </span>
  );

  // ── Runtime: fullscreen overlay ──
  if (mode === 'runtime') {
    return (
      <div
        dir={lang === 'fa' ? 'rtl' : 'ltr'}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 60,
          background: hmiColors.bg,
          color: hmiColors.text,
          display: 'flex',
          flexDirection: 'column',
          padding: 12,
          gap: 10,
          overflowY: 'auto',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 17, fontWeight: 800 }} dir="auto">
            {screenName(screen, lang)}
          </div>
          {runningBadge}
          <div style={{ flex: 1 }} />
          <button type="button" style={hmiBtnStyle} onClick={() => setMode('edit')}>
            <Pencil size={15} /> {L(lang, 'ویرایش', 'Edit')}
          </button>
          <button
            type="button"
            style={{ ...hmiBtnStyle, background: hmiColors.del, borderColor: hmiColors.del, color: '#fff' }}
            onClick={() => setMode('edit')}
          >
            <X size={15} /> {L(lang, 'خروج', 'Exit')}
          </button>
        </div>
        {screenTabs(true)}
        {!isRunning && (
          <div
            style={{
              background: 'rgba(239,68,68,0.12)',
              border: `1px solid ${hmiColors.del}`,
              color: hmiColors.text,
              borderRadius: 10,
              padding: '8px 12px',
              fontSize: 13,
            }}
          >
            {L(
              lang,
              'PLC در حالت STOP است؛ مقادیر نوشته می‌شوند ولی برنامه اجرا نمی‌شود.',
              'PLC is in STOP; values are written but the program is not executing.',
            )}
          </div>
        )}
        {canvas(true)}
      </div>
    );
  }

  // ── Edit mode ──
  const tagValid = !selected?.tag || parseTag(selected.tag) !== null;

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      style={{ display: 'flex', flexDirection: 'column', gap: 10, color: hmiColors.text, padding: 4 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>{L(lang, 'صفحه‌های HMI', 'HMI Screens')}</div>
        {runningBadge}
        <div style={{ flex: 1 }} />
        {onAutoGenerate && (
          <button type="button" onClick={onAutoGenerate} style={hmiBtnStyle}>
            <Plus size={15} /> {L(lang, 'ساخت خودکار HMI', 'Auto-build HMI')}
          </button>
        )}
        <button
          type="button"
          onClick={() => onChange(compactHmiLayout(hmiRef.current, screen.id))}
          style={hmiBtnStyle}
          title={L(lang, 'المان‌ها را فشرده و متناسب مرتب کن', 'Reflow elements to compact proportional sizes')}
        >
          <LayoutGrid size={15} /> {L(lang, 'مرتب‌سازی فشرده', 'Compact layout')}
        </button>
        <button
          type="button"
          onClick={() => setMode('runtime')}
          style={{ ...hmiBtnStyle, background: hmiColors.run, borderColor: hmiColors.run, color: '#0B1F12', fontWeight: 800 }}
        >
          <Play size={15} /> {L(lang, 'اجرای پنل', 'Run panel')}
        </button>
      </div>

      {screenTabs(false)}

      {/* Screen settings */}
      <div style={{ ...hmiCardStyle, display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 120 }}>
          <span style={hmiLabelStyle}>{L(lang, 'نام صفحه (فارسی)', 'Screen name (FA)')}</span>
          <input
            style={hmiInputStyle}
            value={screen.nameFa}
            onChange={(e) => updateScreen(screen.id, { nameFa: e.target.value })}
          />
        </div>
        <div style={{ flex: 1, minWidth: 120 }}>
          <span style={hmiLabelStyle}>{L(lang, 'نام صفحه (انگلیسی)', 'Screen name (EN)')}</span>
          <input
            style={hmiInputStyle}
            value={screen.nameEn}
            onChange={(e) => updateScreen(screen.id, { nameEn: e.target.value })}
          />
        </div>
        <button
          type="button"
          onClick={deleteScreen}
          disabled={hmi.screens.length <= 1}
          style={{
            ...hmiBtnStyle,
            color: hmi.screens.length <= 1 ? hmiColors.muted : hmiColors.del,
            opacity: hmi.screens.length <= 1 ? 0.5 : 1,
          }}
        >
          <Trash2 size={15} /> {L(lang, 'حذف صفحه', 'Delete screen')}
        </button>
      </div>

      {/* Palette */}
      <div>
        <span style={hmiLabelStyle}>{L(lang, 'افزودن المان (سپس با درگ جابه‌جا کنید):', 'Add element (then drag to move):')}</span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {PALETTE.map(({ kind, fa, en, Icon }) => (
            <button key={kind} type="button" style={hmiBtnStyle} onClick={() => addElement(kind)}>
              <Icon size={15} /> {L(lang, fa, en)}
            </button>
          ))}
        </div>
      </div>

      {canvas(false)}

      {/* Undo delete bar */}
      {undoDelete && (
        <div
          style={{
            position: 'fixed',
            insetInline: 12,
            bottom: 76,
            zIndex: 70,
            background: hmiColors.card,
            border: `1px solid ${hmiColors.border}`,
            borderRadius: 12,
            padding: '10px 12px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            boxShadow: '0 8px 28px rgba(0,0,0,0.45)',
          }}
        >
          <span style={{ fontSize: 13, flex: 1 }} dir="auto">
            {L(lang, 'المان حذف شد', 'Element deleted')}: {elementText(undoDelete.el, lang)}
          </span>
          <button
            type="button"
            style={{ ...hmiBtnStyle, background: hmiColors.accent, borderColor: hmiColors.accent, color: '#fff', fontWeight: 700 }}
            onClick={() => {
              onChange(restoreHmiElement(hmiRef.current, undoDelete.screenId, undoDelete.el, undoDelete.index));
              setSelectedId(undoDelete.el.id);
              setUndoDelete(null);
            }}
          >
            {L(lang, 'برگردان', 'Undo')}
          </button>
          <button type="button" style={hmiBtnStyle} onClick={() => setUndoDelete(null)} aria-label="dismiss">
            <X size={15} />
          </button>
        </div>
      )}

      {/* Properties bottom sheet */}
      {selected && sheetOpen ? (
        <div
          style={{
            position: 'fixed',
            insetInline: 0,
            bottom: 0,
            zIndex: 65,
            maxHeight: '72dvh',
            overflowY: 'auto',
            background: hmiColors.bg,
            borderTop: `2px solid ${hmiColors.accent}`,
            borderRadius: '16px 16px 0 0',
            padding: '12px 12px calc(12px + env(safe-area-inset-bottom))',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            boxShadow: '0 -10px 32px rgba(0,0,0,0.5)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <strong style={{ fontSize: 13 }}>
              {L(lang, 'ویرایش المان', 'Edit element')} ·{' '}
              {PALETTE.find((p) => p.kind === selected.kind)?.[lang === 'fa' ? 'fa' : 'en'] ?? selected.kind}
            </strong>
            <div style={{ flex: 1 }} />
            <button type="button" style={hmiBtnStyle} onClick={() => duplicateElement(selected)}>
              <Copy size={14} /> {L(lang, 'تکثیر', 'Duplicate')}
            </button>
            <button
              type="button"
              style={{ ...hmiBtnStyle, background: hmiColors.del, borderColor: hmiColors.del, color: '#fff', fontWeight: 800, padding: '8px 14px' }}
              onClick={() => deleteElement(selected.id)}
            >
              <Trash2 size={15} /> {L(lang, 'حذف المان', 'Delete element')}
            </button>
            <button type="button" style={hmiBtnStyle} onClick={() => setSheetOpen(false)} aria-label="close">
              <X size={15} />
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ flex: 2, minWidth: 170 }}>
              <span style={hmiLabelStyle}>{L(lang, 'نام المان', 'Element name')}</span>
              <input
                style={{ ...hmiInputStyle, fontSize: 16, fontWeight: 700, padding: '10px 12px' }}
                value={elementText(selected, lang)}
                placeholder={L(lang, 'نام را بنویسید', 'Type a name')}
                onChange={(e) =>
                  onChange(renameHmiElement(hmiRef.current, screen.id, selected.id, e.target.value))
                }
              />
            </div>
            <div style={{ flex: 1, minWidth: 140 }}>
              <span style={hmiLabelStyle}>{L(lang, 'نوع المان', 'Element type')}</span>
              <select
                style={{ ...hmiInputStyle, padding: '10px 12px' }}
                value={selected.kind}
                onChange={(e) =>
                  onChange(
                    changeHmiElementKind(
                      hmiRef.current,
                      screen.id,
                      selected.id,
                      e.target.value as HmiElementKind,
                    ),
                  )
                }
              >
                {PALETTE.map(({ kind, fa, en }) => (
                  <option key={kind} value={kind}>
                    {L(lang, fa, en)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 130 }}>
              <span style={hmiLabelStyle}>{L(lang, 'متن فارسی', 'Text (FA)')}</span>
              <input
                style={hmiInputStyle}
                value={selected.textFa}
                onChange={(e) => updateElement(selected.id, { textFa: e.target.value })}
              />
            </div>
            <div style={{ flex: 1, minWidth: 130 }}>
              <span style={hmiLabelStyle}>{L(lang, 'متن انگلیسی', 'Text (EN)')}</span>
              <input
                style={hmiInputStyle}
                value={selected.textEn}
                onChange={(e) => updateElement(selected.id, { textEn: e.target.value })}
              />
            </div>
            {TAGGED_KINDS.includes(selected.kind) && (
              <div style={{ flex: 1, minWidth: 130 }}>
                <span style={hmiLabelStyle}>{L(lang, 'تگ PLC (مثل M0.0 یا MW10)', 'PLC tag (e.g. M0.0 / MW10)')}</span>
                <input
                  dir="ltr"
                  style={{
                    ...hmiInputStyle,
                    fontFamily: 'var(--font-mono, monospace)',
                    borderColor: tagValid ? hmiColors.border : hmiColors.del,
                  }}
                  value={selected.tag ?? ''}
                  list="hmi-tag-suggestions"
                  onChange={(e) => updateElement(selected.id, { tag: e.target.value.toUpperCase() })}
                />
                {symbols && Object.keys(symbols).length > 0 && (
                  <datalist id="hmi-tag-suggestions">
                    {Object.entries(symbols).map(([addr, name]) => (
                      <option key={addr} value={addr} label={name} />
                    ))}
                  </datalist>
                )}
                {!tagValid && (
                  <span style={{ fontSize: 11, color: hmiColors.del }}>
                    {L(lang, 'تگ معتبر نیست (I0.0 / Q0.0 / M0.0 / MW10 / PIW0)', 'Invalid tag (I0.0 / Q0.0 / M0.0 / MW10 / PIW0)')}
                  </span>
                )}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            {selected.kind === 'pushbutton' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={!!selected.momentary}
                  onChange={(e) => updateElement(selected.id, { momentary: e.target.checked })}
                />
                {L(lang, 'لحظه‌ای (فقط هنگام فشار)', 'Momentary (while pressed)')}
              </label>
            )}

            {NUMERIC_KINDS.includes(selected.kind) && (
              <>
                <div style={{ width: 90 }}>
                  <span style={hmiLabelStyle}>Min</span>
                  <input
                    dir="ltr"
                    type="number"
                    style={hmiInputStyle}
                    value={selected.min ?? 0}
                    onChange={(e) => updateElement(selected.id, { min: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                <div style={{ width: 90 }}>
                  <span style={hmiLabelStyle}>Max</span>
                  <input
                    dir="ltr"
                    type="number"
                    style={hmiInputStyle}
                    value={selected.max ?? 100}
                    onChange={(e) => updateElement(selected.id, { max: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                <div style={{ width: 90 }}>
                  <span style={hmiLabelStyle}>{L(lang, 'واحد', 'Unit')}</span>
                  <input
                    style={hmiInputStyle}
                    value={selected.unit ?? ''}
                    onChange={(e) => updateElement(selected.id, { unit: e.target.value })}
                  />
                </div>
              </>
            )}

            {selected.kind === 'navButton' && (
              <div style={{ minWidth: 160 }}>
                <span style={hmiLabelStyle}>{L(lang, 'صفحه مقصد', 'Target screen')}</span>
                <select
                  style={hmiInputStyle}
                  value={selected.targetScreenId ?? ''}
                  onChange={(e) => updateElement(selected.id, { targetScreenId: e.target.value || undefined })}
                >
                  <option value="">{L(lang, '— انتخاب —', '— select —')}</option>
                  {hmi.screens
                    .filter((s) => s.id !== screen.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {screenName(s, lang)}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {(selected.kind === 'lamp' || selected.kind === 'pushbutton' || selected.kind === 'selector' || selected.kind === 'barGraph' || selected.kind === 'gauge') && (
              <div>
                <span style={hmiLabelStyle}>{L(lang, 'رنگ روشن', 'On colour')}</span>
                <div style={{ display: 'flex', gap: 5 }}>
                  {HMI_COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={c}
                      onClick={() => updateElement(selected.id, { colorOn: c })}
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        background: c,
                        border: (selected.colorOn || '#22C55E') === c ? '2px solid #fff' : `1px solid ${hmiColors.border}`,
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Position / size steppers */}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <Stepper label={L(lang, 'ستون X', 'Column X')} value={selected.x} onChange={(v) => updateElement(selected.id, { x: v })} />
            <Stepper label={L(lang, 'ردیف Y', 'Row Y')} value={selected.y} onChange={(v) => updateElement(selected.id, { y: v })} />
            <Stepper label={L(lang, 'عرض W', 'Width W')} value={selected.w} onChange={(v) => updateElement(selected.id, { w: v })} />
            <Stepper label={L(lang, 'ارتفاع H', 'Height H')} value={selected.h} onChange={(v) => updateElement(selected.id, { h: v })} />
            <div style={{ display: 'flex', gap: 4 }} dir="ltr">
              <button type="button" style={{ ...hmiBtnStyle, padding: '5px 7px' }} onClick={() => updateElement(selected.id, { x: selected.x - 1 })} aria-label="left">
                <ChevronLeft size={15} />
              </button>
              <button type="button" style={{ ...hmiBtnStyle, padding: '5px 7px' }} onClick={() => updateElement(selected.id, { x: selected.x + 1 })} aria-label="right">
                <ChevronRight size={15} />
              </button>
              <button type="button" style={{ ...hmiBtnStyle, padding: '5px 7px' }} onClick={() => updateElement(selected.id, { y: selected.y - 1 })} aria-label="up">
                <ChevronUp size={15} />
              </button>
              <button type="button" style={{ ...hmiBtnStyle, padding: '5px 7px' }} onClick={() => updateElement(selected.id, { y: selected.y + 1 })} aria-label="down">
                <ChevronDown size={15} />
              </button>
            </div>
          </div>
        </div>
      ) : selected ? (
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          style={{ ...hmiBtnStyle, alignSelf: 'center', padding: '10px 18px', fontWeight: 700 }}
        >
          <Pencil size={15} /> {L(lang, 'ویرایش المان انتخاب‌شده', 'Edit selected element')}: {elementText(selected, lang)}
        </button>
      ) : (
        <div style={{ fontSize: 12, color: hmiColors.muted, textAlign: 'center', padding: 6 }}>
          {L(
            lang,
            'روی یک المان بزنید تا نام، تگ و حذف آن را ویرایش کنید؛ با درگ جابه‌جا می‌شود.',
            'Tap an element to rename, retag or delete it; drag to move it.',
          )}
        </div>
      )}
    </div>
  );
};

export default HmiScreenView;
