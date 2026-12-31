// Shared small helpers + theme styles for the HMI modules.
// Colours come from the app theme variables (index.css) with fallbacks,
// so the HMI follows the app's dark industrial look. No bright yellow.
import type { CSSProperties } from 'react';
import { normalizeTag, type HmiLang } from './hmiTypes';

/** Inline bilingual string: L(lang, 'فارسی', 'English'). */
export function L(lang: HmiLang, fa: string, en: string): string {
  return lang === 'fa' ? fa : en;
}

export const hmiColors = {
  bg: 'var(--theme-bg, #131922)',
  bar: 'var(--theme-bar, #19212C)',
  card: 'var(--theme-card, #1E2733)',
  button: 'var(--theme-button, #2B3644)',
  buttonHover: 'var(--theme-button-hover, #364455)',
  border: 'var(--theme-border, #2B3644)',
  text: 'var(--theme-text, #E8EAED)',
  muted: 'var(--theme-text-muted, #A7B0BC)',
  run: 'var(--theme-run, #22C55E)',
  del: 'var(--theme-delete, #EF4444)',
  accent: '#3B82F6',
  steel: '#64748B',
};

/** Preset "on" colours offered in the inspector (deliberately no yellow). */
export const HMI_COLOR_PRESETS = ['#22C55E', '#EF4444', '#3B82F6', '#94A3B8', '#F97316'];

export const hmiInputStyle: CSSProperties = {
  background: hmiColors.bg,
  border: `1px solid ${hmiColors.border}`,
  color: hmiColors.text,
  borderRadius: 8,
  padding: '6px 8px',
  fontSize: 13,
  minWidth: 0,
  width: '100%',
  outline: 'none',
};

export const hmiBtnStyle: CSSProperties = {
  background: hmiColors.button,
  border: `1px solid ${hmiColors.border}`,
  color: hmiColors.text,
  borderRadius: 8,
  padding: '6px 10px',
  fontSize: 13,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  justifyContent: 'center',
  whiteSpace: 'nowrap',
};

export const hmiCardStyle: CSSProperties = {
  background: hmiColors.card,
  border: `1px solid ${hmiColors.border}`,
  borderRadius: 12,
  padding: 12,
};

export const hmiLabelStyle: CSSProperties = {
  fontSize: 11,
  color: hmiColors.muted,
  display: 'block',
  marginBottom: 4,
};

/** Read a tag as boolean (numbers: non-zero = true). Missing tag = false. */
export function tagBool(tagValues: Record<string, number | boolean>, tag?: string): boolean {
  if (!tag) return false;
  const v = tagValues[normalizeTag(tag)] ?? tagValues[tag];
  return typeof v === 'boolean' ? v : typeof v === 'number' ? v !== 0 : false;
}

/** Read a tag as number (booleans: true = 1). Missing tag = 0. */
export function tagNum(tagValues: Record<string, number | boolean>, tag?: string): number {
  if (!tag) return 0;
  const v = tagValues[normalizeTag(tag)] ?? tagValues[tag];
  return typeof v === 'number' ? v : v === true ? 1 : 0;
}

export function clampNum(v: number, min?: number, max?: number): number {
  let out = v;
  if (typeof min === 'number' && Number.isFinite(min)) out = Math.max(min, out);
  if (typeof max === 'number' && Number.isFinite(max)) out = Math.min(max, out);
  return out;
}

/** 0..1 fraction of value within [min,max] (defaults 0..100). */
export function fractionOf(value: number, min?: number, max?: number): number {
  const lo = typeof min === 'number' && Number.isFinite(min) ? min : 0;
  const hi = typeof max === 'number' && Number.isFinite(max) ? max : 100;
  if (hi === lo) return 0;
  return Math.max(0, Math.min(1, (value - lo) / (hi - lo)));
}

export function formatNum(v: number): string {
  if (!Number.isFinite(v)) return '—';
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

export function formatTime(ts: number, lang: HmiLang): string {
  try {
    return new Date(ts).toLocaleTimeString(lang === 'fa' ? 'fa-IR' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return new Date(ts).toISOString().slice(11, 19);
  }
}
