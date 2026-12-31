// ─────────────────────────────────────────────────────────────────────────────
// HMI data model for SIMATIC LAD Studio Mobile
// Pure data + helpers. Everything here is JSON-serializable so the whole
// HmiProject can be embedded in the project JSON as-is.
// ─────────────────────────────────────────────────────────────────────────────

export type HmiLang = 'fa' | 'en';

export type HmiElementKind =
  | 'pushbutton'
  | 'lamp'
  | 'selector'
  | 'numericDisplay'
  | 'numericInput'
  | 'barGraph'
  | 'gauge'
  | 'label'
  | 'navButton';

export interface HmiElement {
  id: string;
  kind: HmiElementKind;
  /** Grid position/size in grid units on a 12-column grid (x: 0..11). */
  x: number;
  y: number;
  w: number;
  h: number;
  textFa: string;
  textEn: string;
  /** PLC tag, e.g. 'I0.0', 'Q0.0', 'M0.0', 'MW10', 'PIW0'. Absent for labels/nav. */
  tag?: string;
  /** Pushbutton only: true = momentary (1 while pressed), false/undefined = toggle. */
  momentary?: boolean;
  /** Numeric kinds (display/input/bar/gauge): scale + engineering unit. */
  min?: number;
  max?: number;
  unit?: string;
  /** NavButton only: id of the screen to jump to. */
  targetScreenId?: string;
  /** Lamp / pushbutton / selector "on" colour (hex). Defaults to theme green. */
  colorOn?: string;
}

export interface HmiScreen {
  id: string;
  nameFa: string;
  nameEn: string;
  elements: HmiElement[];
}

export type HmiAlarmCondition = 'true' | 'false' | 'above' | 'below';

export interface HmiAlarmDef {
  id: string;
  tag: string;
  condition: HmiAlarmCondition;
  /** Only for 'above' / 'below'. */
  threshold?: number;
  textFa: string;
  textEn: string;
}

export interface HmiRecipe {
  id: string;
  nameFa: string;
  nameEn: string;
  /** tag → value to write when the recipe is applied. */
  values: Record<string, number | boolean>;
}

export interface HmiProject {
  version: 1;
  screens: HmiScreen[];
  alarms: HmiAlarmDef[];
  recipes: HmiRecipe[];
}

export const HMI_GRID_COLS = 12;

// ─── ids ─────────────────────────────────────────────────────────────────────

let idCounter = 0;
export function newHmiId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

// ─── Tag parsing ─────────────────────────────────────────────────────────────

export type HmiTagArea = 'I' | 'Q' | 'M' | 'PI' | 'PQ';
export type HmiTagKind = 'bit' | 'byte' | 'word' | 'dword';

export interface ParsedTag {
  area: HmiTagArea;
  kind: HmiTagKind;
  byte: number;
  /** Only for kind === 'bit' (0..7). */
  bit?: number;
  /** Canonical form, e.g. 'M0.0', 'MW10', 'PIW0'. Use this as the tagValues key. */
  normalized: string;
}

const BIT_TAG_RE = /^([IQM])(\d+)\.(\d+)$/;
const WORD_TAG_RE = /^(PI|PQ|[IQM])([BWD])(\d+)$/;

/**
 * Parse a Siemens-style tag: I0.0 / Q1.7 / M0.0 (bit),
 * IB0 / MW10 / QD4 (byte/word/dword), PIW0 / PQW2 (analog).
 * Returns null for anything unrecognised.
 */
export function parseTag(raw: string | undefined | null): ParsedTag | null {
  if (!raw) return null;
  const s = raw.trim().toUpperCase().replace(/\s+/g, '');
  const bit = BIT_TAG_RE.exec(s);
  if (bit) {
    const byte = parseInt(bit[2], 10);
    const bitNo = parseInt(bit[3], 10);
    if (bitNo > 7) return null;
    return {
      area: bit[1] as HmiTagArea,
      kind: 'bit',
      byte,
      bit: bitNo,
      normalized: `${bit[1]}${byte}.${bitNo}`,
    };
  }
  const word = WORD_TAG_RE.exec(s);
  if (word) {
    const size = word[2];
    const byte = parseInt(word[3], 10);
    return {
      area: word[1] as HmiTagArea,
      kind: size === 'B' ? 'byte' : size === 'W' ? 'word' : 'dword',
      byte,
      normalized: `${word[1]}${size}${byte}`,
    };
  }
  return null;
}

export function isBitTag(tag: string | undefined | null): boolean {
  return parseTag(tag)?.kind === 'bit';
}

/** Numeric (byte/word/dword/analog) tag — the kind trends & numeric fields use. */
export function isWordTag(tag: string | undefined | null): boolean {
  const p = parseTag(tag);
  return p !== null && p.kind !== 'bit';
}

/** Canonical key for tagValues lookups; falls back to the trimmed upper-case input. */
export function normalizeTag(tag: string): string {
  return parseTag(tag)?.normalized ?? tag.trim().toUpperCase();
}

// ─── Element factory / defaults ──────────────────────────────────────────────

const KIND_DEFAULTS: Record<
  HmiElementKind,
  { w: number; h: number; textFa: string; textEn: string; extra: Partial<HmiElement> }
> = {
  pushbutton: { w: 3, h: 2, textFa: 'دکمه', textEn: 'Button', extra: { tag: 'M0.0', momentary: true } },
  lamp: { w: 3, h: 2, textFa: 'چراغ', textEn: 'Lamp', extra: { tag: 'Q0.0' } },
  selector: { w: 3, h: 2, textFa: 'سلکتور', textEn: 'Selector', extra: { tag: 'M0.2' } },
  numericDisplay: { w: 4, h: 2, textFa: 'مقدار', textEn: 'Value', extra: { tag: 'MW10', min: 0, max: 100, unit: '' } },
  numericInput: { w: 4, h: 2, textFa: 'ورودی عددی', textEn: 'Numeric input', extra: { tag: 'MW12', min: 0, max: 100, unit: '' } },
  barGraph: { w: 4, h: 2, textFa: 'نمودار میله‌ای', textEn: 'Bar graph', extra: { tag: 'MW10', min: 0, max: 100, unit: '' } },
  gauge: { w: 4, h: 3, textFa: 'گیج', textEn: 'Gauge', extra: { tag: 'MW10', min: 0, max: 100, unit: '' } },
  label: { w: 6, h: 1, textFa: 'برچسب', textEn: 'Label', extra: {} },
  navButton: { w: 3, h: 2, textFa: 'صفحه بعد', textEn: 'Next screen', extra: {} },
};

/** Compact proportional size per kind on the 12-col grid (rectangles, not squares). */
export const HMI_COMPACT_SIZE: Record<HmiElementKind, { w: number; h: number }> = {
  pushbutton: { w: 3, h: 2 },
  lamp: { w: 3, h: 2 },
  selector: { w: 3, h: 2 },
  numericDisplay: { w: 4, h: 2 },
  numericInput: { w: 4, h: 2 },
  barGraph: { w: 4, h: 2 },
  gauge: { w: 4, h: 3 },
  label: { w: 12, h: 1 },
  navButton: { w: 3, h: 2 },
};

export function createHmiElement(kind: HmiElementKind, x = 0, y = 0): HmiElement {
  const d = KIND_DEFAULTS[kind];
  return clampElementToGrid({
    id: newHmiId('el'),
    kind,
    x,
    y,
    w: d.w,
    h: d.h,
    textFa: d.textFa,
    textEn: d.textEn,
    ...d.extra,
  });
}

/** Keep an element inside the 12-column grid with sane minimum size. */
export function clampElementToGrid(el: HmiElement): HmiElement {
  const w = Math.max(1, Math.min(HMI_GRID_COLS, Math.round(el.w) || 1));
  const h = Math.max(1, Math.min(12, Math.round(el.h) || 1));
  const x = Math.max(0, Math.min(HMI_GRID_COLS - w, Math.round(el.x) || 0));
  const y = Math.max(0, Math.min(40, Math.round(el.y) || 0));
  return { ...el, x, y, w, h };
}

export function elementText(el: HmiElement, lang: HmiLang): string {
  return (lang === 'fa' ? el.textFa : el.textEn) || el.textEn || el.textFa || '';
}

export function screenName(screen: HmiScreen, lang: HmiLang): string {
  return (lang === 'fa' ? screen.nameFa : screen.nameEn) || screen.nameEn || screen.nameFa || '';
}

// ─── Default project ─────────────────────────────────────────────────────────

export function createDefaultHmiProject(): HmiProject {
  const mainId = newHmiId('scr');
  const detailId = newHmiId('scr');
  return {
    version: 1,
    screens: [
      {
        id: mainId,
        nameFa: 'صفحه اصلی',
        nameEn: 'Main',
        elements: [
          { id: newHmiId('el'), kind: 'label', x: 0, y: 0, w: 12, h: 1, textFa: 'پنل اپراتور', textEn: 'Operator Panel' },
          { id: newHmiId('el'), kind: 'pushbutton', x: 0, y: 1, w: 4, h: 2, textFa: 'استارت', textEn: 'START', tag: 'M0.0', momentary: true, colorOn: '#22C55E' },
          { id: newHmiId('el'), kind: 'pushbutton', x: 4, y: 1, w: 4, h: 2, textFa: 'استپ', textEn: 'STOP', tag: 'M0.1', momentary: true, colorOn: '#EF4444' },
          { id: newHmiId('el'), kind: 'lamp', x: 8, y: 1, w: 4, h: 2, textFa: 'موتور روشن', textEn: 'Motor Run', tag: 'Q0.0', colorOn: '#22C55E' },
          { id: newHmiId('el'), kind: 'numericDisplay', x: 0, y: 3, w: 6, h: 2, textFa: 'سرعت', textEn: 'Speed', tag: 'MW10', min: 0, max: 100, unit: 'rpm' },
          { id: newHmiId('el'), kind: 'barGraph', x: 6, y: 3, w: 6, h: 2, textFa: 'سرعت', textEn: 'Speed', tag: 'MW10', min: 0, max: 100, unit: 'rpm' },
          { id: newHmiId('el'), kind: 'navButton', x: 0, y: 5, w: 6, h: 2, textFa: 'جزئیات ◀', textEn: 'Details ▶', targetScreenId: detailId },
        ],
      },
      {
        id: detailId,
        nameFa: 'جزئیات',
        nameEn: 'Details',
        elements: [
          { id: newHmiId('el'), kind: 'label', x: 0, y: 0, w: 12, h: 1, textFa: 'تنظیمات و نمایش', textEn: 'Settings & Display' },
          { id: newHmiId('el'), kind: 'gauge', x: 0, y: 1, w: 6, h: 3, textFa: 'سرعت', textEn: 'Speed', tag: 'MW10', min: 0, max: 100, unit: 'rpm' },
          { id: newHmiId('el'), kind: 'numericInput', x: 6, y: 1, w: 6, h: 2, textFa: 'نقطه تنظیم', textEn: 'Setpoint', tag: 'MW12', min: 0, max: 100, unit: 'rpm' },
          { id: newHmiId('el'), kind: 'selector', x: 6, y: 3, w: 6, h: 2, textFa: 'حالت خودکار', textEn: 'Auto mode', tag: 'M0.2' },
          { id: newHmiId('el'), kind: 'navButton', x: 0, y: 5, w: 6, h: 2, textFa: 'بازگشت به اصلی', textEn: 'Back to Main', targetScreenId: mainId },
        ],
      },
    ],
    alarms: [
      {
        id: newHmiId('alm'),
        tag: 'MW10',
        condition: 'above',
        threshold: 90,
        textFa: 'سرعت بیش از حد مجاز است',
        textEn: 'Speed above limit',
      },
    ],
    recipes: [
      {
        id: newHmiId('rcp'),
        nameFa: 'حالت عادی',
        nameEn: 'Normal mode',
        values: { MW12: 50, 'M0.2': true },
      },
    ],
  };
}

/** Defensive normalisation for data loaded from project JSON (old/partial files). */
export function ensureHmiProject(raw: unknown): HmiProject {
  if (!raw || typeof raw !== 'object') return createDefaultHmiProject();
  const p = raw as Partial<HmiProject>;
  if (!Array.isArray(p.screens) || p.screens.length === 0) return createDefaultHmiProject();
  return {
    version: 1,
    screens: p.screens.map((s) => ({
      id: s.id || newHmiId('scr'),
      nameFa: s.nameFa ?? '',
      nameEn: s.nameEn ?? '',
      elements: (Array.isArray(s.elements) ? s.elements : []).map((el) =>
        clampElementToGrid({ ...el, id: el.id || newHmiId('el') }),
      ),
    })),
    alarms: Array.isArray(p.alarms) ? p.alarms : [],
    recipes: Array.isArray(p.recipes) ? p.recipes : [],
  };
}
