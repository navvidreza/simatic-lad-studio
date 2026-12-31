import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Trash2 } from 'lucide-react';
import { normalizeTag, parseTag, type HmiLang } from './hmiTypes';
import {
  L,
  formatNum,
  hmiBtnStyle,
  hmiCardStyle,
  hmiColors,
  hmiInputStyle,
  hmiLabelStyle,
  tagNum,
} from './hmiUtils';

export interface HmiTrendProps {
  lang: HmiLang;
  tagValues: Record<string, number | boolean>;
}

interface TrendPoint {
  t: number;
  v: number;
}

const SAMPLE_MS = 500;
const MAX_POINTS = 240; // 240 × 500 ms = 2 minutes of history
const PRESETS = ['MW10', 'MW12', 'PIW0', 'MW0'];
const CHART_W = 640;
const CHART_H = 260;
const PAD = { l: 8, r: 8, t: 14, b: 14 };

export const HmiTrend: React.FC<HmiTrendProps> = ({ lang, tagValues }) => {
  const [tagInput, setTagInput] = useState('MW10');
  const [tag, setTag] = useState('MW10');
  const [points, setPoints] = useState<TrendPoint[]>([]);
  const [paused, setPaused] = useState(false);
  const tagValuesRef = useRef(tagValues);
  tagValuesRef.current = tagValues;

  const tagValid = parseTag(tagInput) !== null && parseTag(tagInput)?.kind !== 'bit';

  const applyTag = (raw: string) => {
    const p = parseTag(raw);
    if (!p || p.kind === 'bit') return;
    setTag(p.normalized);
    setTagInput(p.normalized);
    setPoints([]);
  };

  // Sample the chosen tag every 500 ms into a ring buffer.
  useEffect(() => {
    if (paused) return;
    const sample = () => {
      const v = tagNum(tagValuesRef.current, tag);
      setPoints((old) => {
        const next = [...old, { t: Date.now(), v }];
        return next.length > MAX_POINTS ? next.slice(next.length - MAX_POINTS) : next;
      });
    };
    sample();
    const id = window.setInterval(sample, SAMPLE_MS);
    return () => window.clearInterval(id);
  }, [tag, paused]);

  const current = tagNum(tagValues, tag);

  const { min, max, polyline, areaPath } = useMemo(() => {
    if (points.length === 0) return { min: 0, max: 100, polyline: '', areaPath: '' };
    let lo = Math.min(...points.map((p) => p.v));
    let hi = Math.max(...points.map((p) => p.v));
    if (hi === lo) {
      hi += 1;
      lo -= 1;
    }
    const pad = (hi - lo) * 0.1;
    lo -= pad;
    hi += pad;
    const innerW = CHART_W - PAD.l - PAD.r;
    const innerH = CHART_H - PAD.t - PAD.b;
    const xFor = (i: number) =>
      PAD.l + (points.length <= 1 ? innerW : (i / (MAX_POINTS - 1)) * innerW + (innerW - ((points.length - 1) / (MAX_POINTS - 1)) * innerW));
    const yFor = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * innerH;
    const coords = points.map((p, i) => `${xFor(i).toFixed(1)},${yFor(p.v).toFixed(1)}`);
    const line = coords.join(' ');
    const area =
      points.length > 1
        ? `M ${coords[0].replace(',', ' ')} L ${coords.slice(1).join(' L ').replace(/,/g, ' ')} L ${xFor(points.length - 1).toFixed(1)} ${CHART_H - PAD.b} L ${xFor(0).toFixed(1)} ${CHART_H - PAD.b} Z`
        : '';
    return { min: lo, max: hi, polyline: line, areaPath: area };
  }, [points]);

  const spanSec = points.length > 1 ? Math.round((points[points.length - 1].t - points[0].t) / 1000) : 0;

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      style={{ display: 'flex', flexDirection: 'column', gap: 12, color: hmiColors.text, padding: 4 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 15 }}>{L(lang, 'ترند (نمودار زمانی)', 'Trend')}</strong>
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            color: paused ? hmiColors.muted : hmiColors.run,
          }}
          dir="ltr"
        >
          {paused ? '❚❚ PAUSED' : '● LIVE'}
        </span>
        <div style={{ flex: 1 }} />
        <button type="button" style={hmiBtnStyle} onClick={() => setPaused((p) => !p)}>
          {paused ? <Play size={15} /> : <Pause size={15} />}
          {paused ? L(lang, 'ادامه', 'Resume') : L(lang, 'توقف', 'Pause')}
        </button>
        <button type="button" style={hmiBtnStyle} onClick={() => setPoints([])}>
          <Trash2 size={15} /> {L(lang, 'پاک کردن', 'Clear')}
        </button>
      </div>

      {/* Tag picker */}
      <div style={{ ...hmiCardStyle, display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div style={{ width: 150 }}>
          <span style={hmiLabelStyle}>{L(lang, 'تگ عددی/آنالوگ', 'Word / analog tag')}</span>
          <input
            dir="ltr"
            style={{
              ...hmiInputStyle,
              fontFamily: 'var(--font-mono, monospace)',
              borderColor: tagValid ? hmiColors.border : hmiColors.del,
            }}
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyTag(tagInput);
            }}
          />
        </div>
        <button
          type="button"
          disabled={!tagValid}
          onClick={() => applyTag(tagInput)}
          style={{
            ...hmiBtnStyle,
            background: tagValid ? hmiColors.accent : hmiColors.button,
            borderColor: tagValid ? hmiColors.accent : hmiColors.border,
            color: '#fff',
            opacity: tagValid ? 1 : 0.55,
          }}
        >
          {L(lang, 'نمایش', 'Show')}
        </button>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} dir="ltr">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => applyTag(p)}
              style={{
                ...hmiBtnStyle,
                fontFamily: 'var(--font-mono, monospace)',
                background: tag === p ? hmiColors.accent : hmiColors.button,
                borderColor: tag === p ? hmiColors.accent : hmiColors.border,
                color: tag === p ? '#fff' : hmiColors.text,
              }}
            >
              {p}
            </button>
          ))}
        </div>
        {!tagValid && (
          <span style={{ fontSize: 11, color: hmiColors.del, width: '100%' }}>
            {L(lang, 'تگ عددی معتبر وارد کنید (مثل MW10 یا PIW0).', 'Enter a valid word tag (e.g. MW10 or PIW0).')}
          </span>
        )}
      </div>

      {/* Chart */}
      <div style={{ ...hmiCardStyle, padding: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
          <span dir="ltr" style={{ fontFamily: 'var(--font-mono, monospace)', fontWeight: 800, fontSize: 15 }}>
            {normalizeTag(tag)}
          </span>
          <span dir="ltr" style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 20, fontWeight: 800, color: hmiColors.run }}>
            {formatNum(current)}
          </span>
        </div>

        <div dir="ltr" style={{ position: 'relative' }}>
          <svg
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            style={{ width: '100%', display: 'block', background: '#10151D', borderRadius: 8 }}
            role="img"
            aria-label={`Trend of ${tag}`}
          >
            {/* horizontal grid lines */}
            {[0.25, 0.5, 0.75].map((f) => (
              <line
                key={f}
                x1={PAD.l}
                x2={CHART_W - PAD.r}
                y1={PAD.t + f * (CHART_H - PAD.t - PAD.b)}
                y2={PAD.t + f * (CHART_H - PAD.t - PAD.b)}
                stroke={hmiColors.border}
                strokeWidth={1}
                strokeDasharray="4 5"
                opacity={0.55}
              />
            ))}
            {areaPath && <path d={areaPath} fill="rgba(34,197,94,0.14)" stroke="none" />}
            {polyline && (
              <polyline
                points={polyline}
                fill="none"
                stroke={hmiColors.run}
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            <text x={PAD.l + 2} y={PAD.t - 3} fill={hmiColors.muted} fontSize={12} fontFamily="monospace">
              {formatNum(max)}
            </text>
            <text x={PAD.l + 2} y={CHART_H - 2} fill={hmiColors.muted} fontSize={12} fontFamily="monospace">
              {formatNum(min)}
            </text>
          </svg>
          {points.length === 0 && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: hmiColors.muted,
                fontSize: 13,
              }}
            >
              {L(lang, 'در حال نمونه‌برداری…', 'Sampling…')}
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 11,
            color: hmiColors.muted,
            marginTop: 6,
          }}
        >
          <span>
            {L(lang, 'نمونه‌ها: ', 'Samples: ')}
            <span dir="ltr">{points.length} / {MAX_POINTS}</span>
          </span>
          <span>
            {L(lang, 'بازه: ', 'Span: ')}
            <span dir="ltr">{spanSec}s</span>
            {' · '}
            {L(lang, 'هر ۵۰۰ میلی‌ثانیه', 'every 500 ms')}
          </span>
          <span dir="ltr">
            min {points.length ? formatNum(Math.min(...points.map((p) => p.v))) : '—'} · max{' '}
            {points.length ? formatNum(Math.max(...points.map((p) => p.v))) : '—'}
          </span>
        </div>
      </div>
    </div>
  );
};

export default HmiTrend;
