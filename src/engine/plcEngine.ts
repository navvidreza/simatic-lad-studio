import {
  AnalogParams,
  AnalogState,
  BoxPinKey,
  BranchCloseMode,
  BranchClosingOption,
  BranchNode,
  ElementNode,
  ElementType,
  EvaluationResult,
  LadderNode,
  Network,
  NodePowerState,
  Pin2Config,
  PlcMemory,
  ProjectSnapshot,
  SelectionTarget,
} from '../types/plc';

let idSeq = 100;
export function genId(prefix = 'n'): string {
  idSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${idSeq}`;
}

export const CMP_OPS: Record<string, string> = {
  CMP_EQ: '==',
  CMP_NE: '<>',
  CMP_GT: '>',
  CMP_LT: '<',
  CMP_GE: '>=',
  CMP_LE: '<=',
};

export const S5_TIMER_BOX_TYPES: ElementType[] = [
  'S_PULSE',
  'S_PEXT',
  'S_ODT',
  'S_ODTS',
  'S_OFFDT',
];
export const S5_TIMER_COIL_TYPES: ElementType[] = [
  'SP_COIL',
  'SE_COIL',
  'SD_COIL',
  'SS_COIL',
  'SF_COIL',
];
export const IEC_TIMER_TYPES: ElementType[] = ['TON', 'TOF', 'TP'];
export const ALL_TIMER_TYPES: ElementType[] = [
  ...S5_TIMER_BOX_TYPES,
  ...S5_TIMER_COIL_TYPES,
  ...IEC_TIMER_TYPES,
];

export const S5_COUNTER_BOX_TYPES: ElementType[] = ['S_CU', 'S_CD', 'S_CUD'];
export const S5_COUNTER_COIL_TYPES: ElementType[] = ['SC_COIL', 'CU_COIL', 'CD_COIL'];
export const IEC_COUNTER_TYPES: ElementType[] = ['CTU', 'CTD'];
export const ALL_COUNTER_TYPES: ElementType[] = [
  ...S5_COUNTER_BOX_TYPES,
  ...S5_COUNTER_COIL_TYPES,
  ...IEC_COUNTER_TYPES,
];

export const COMPARE_TYPES: ElementType[] = [
  'CMP_EQ',
  'CMP_NE',
  'CMP_GT',
  'CMP_LT',
  'CMP_GE',
  'CMP_LE',
];
export const CONVERT_TYPES: ElementType[] = ['INV_I', 'NEG_I', 'BCD_I', 'I_BCD'];
export const MATH_INT_TYPES: ElementType[] = ['ADD_I', 'SUB_I', 'MUL_I', 'DIV_I'];
export const MATH_REAL_TYPES: ElementType[] = ['ADD_R', 'SUB_R', 'MUL_R', 'DIV_R'];
export const WORD_LOGIC_TYPES: ElementType[] = [
  'WAND_W',
  'WOR_W',
  'WXOR_W',
  'SHL_W',
  'SHR_W',
];
export const JUMP_TYPES: ElementType[] = ['JMP', 'JMPN', 'LBL'];

export const ANALOG_TYPES: ElementType[] = [
  'SCALE',
  'UNSCALE',
  'LIMIT',
  'FILTER',
  'RAMP',
  'HYSTERESIS',
  'PID',
  'AVG',
  'TOTALIZER',
];

export function isAnalogType(type: ElementType): boolean {
  return ANALOG_TYPES.includes(type);
}

/** Nominal S7 analog raw range: 0..27648 unipolar, -27648..27648 bipolar. */
export const ANALOG_RAW_NOMINAL = 27648;
/** Overrange limit: |raw| beyond this is a module error (RET_VAL <> 0). */
export const ANALOG_RAW_OVERRANGE = 32511;
/** 4-20 mA wire-break threshold: raw below this (approx. < 3.52 mA) is an error. */
export const ANALOG_WIRE_BREAK_RAW = -4864;

/** Default analog FB parameters; merged under el.analog at evaluation time. */
export function defaultAnalogParams(type: ElementType): AnalogParams {
  switch (type) {
    case 'SCALE':
    case 'UNSCALE':
      return { lo: 0, hi: 100, bipolar: false };
    case 'LIMIT':
      return { mn: 0, mx: 100, lo: 0, hi: 100 };
    case 'FILTER':
      return { tauMs: 1000 };
    case 'RAMP':
      return { rateUp: 10, rateDown: 10 };
    case 'HYSTERESIS':
      return { lo: 20, hi: 80 };
    case 'PID':
      return {
        kp: 1,
        tiMs: 10000,
        tdMs: 0,
        lo: 0,
        hi: 100,
        manual: false,
        manualValue: 0,
      };
    case 'AVG':
      return { samples: 10 };
    case 'TOTALIZER':
      return { unit: 'h', resetAddr: '' };
    default:
      return {};
  }
}

/** Effective analog params for an element: defaults + stored overrides. */
export function getAnalogParams(el: ElementNode): AnalogParams {
  const merged: AnalogParams = { ...defaultAnalogParams(el.type) };
  if (el.analog) {
    for (const [k, v] of Object.entries(el.analog)) {
      if (v !== undefined) (merged as Record<string, unknown>)[k] = v;
    }
  }
  return merged;
}

export function createAnalogState(): AnalogState {
  return {
    value: 0,
    integral: 0,
    prevPv: 0,
    buffer: [],
    total: 0,
    q: false,
    error: false,
    initialized: false,
  };
}

/**
 * Sets a raw analog input channel (PIW0/PIW2/...), keeping the legacy ai0
 * field in sync when channel 0 is written. UI code should use this instead
 * of writing mem.ai / mem.ai0 separately.
 */
export function setAnalogInput(mem: PlcMemory, channel: string, rawCounts: number): void {
  const s = normalizeAddress(channel);
  const m = /^(?:PIW|IW|AIW)(\d+)$/.exec(s);
  const key = m ? `PIW${m[1]}` : s;
  if (!mem.ai) mem.ai = {};
  mem.ai[key] = rawCounts;
  if (key === 'PIW0') mem.ai0 = rawCounts;
}

export function createInitialMemory(initialWords?: Record<string, number>): PlcMemory {
  const inputs: Record<string, boolean> = {};
  const outputs: Record<string, boolean> = {};
  const markers: Record<string, boolean> = {};

  for (let byte = 0; byte < 4; byte++) {
    for (let bit = 0; bit < 8; bit++) {
      inputs[`I${byte}.${bit}`] = false;
      outputs[`Q${byte}.${bit}`] = false;
      markers[`M${byte}.${bit}`] = false;
    }
  }

  const words: Record<string, number> = {
    MW0: 0,
    MW2: 0,
    MW4: 0,
    MW6: 0,
    MW8: 0,
    MW10: 0,
    MW12: 0,
    MW14: 0,
    ...(initialWords || {}),
  };

  return {
    inputs,
    outputs,
    markers,
    br: false,
    words,
    ai0: 0,
    // PIW0 intentionally absent: readNum falls back to ai0 (legacy slider).
    ai: { PIW2: 0 },
    aq: { PQW0: 0, PQW2: 0 },
    analog: {},
    edgeFlags: {},
    timers: {},
    counters: {},
  };
}

export function cloneMemory(mem: PlcMemory): PlcMemory {
  const timers: PlcMemory['timers'] = {};
  for (const k of Object.keys(mem.timers)) {
    timers[k] = { ...mem.timers[k] };
  }
  const counters: PlcMemory['counters'] = {};
  for (const k of Object.keys(mem.counters)) {
    counters[k] = { ...mem.counters[k] };
  }
  // Analog state (guarded: memory objects from older saves may lack these)
  const analog: PlcMemory['analog'] = {};
  for (const k of Object.keys(mem.analog ?? {})) {
    const st = mem.analog[k];
    analog[k] = { ...createAnalogState(), ...st, buffer: [...(st.buffer ?? [])] };
  }
  return {
    inputs: { ...mem.inputs },
    outputs: { ...mem.outputs },
    markers: { ...mem.markers },
    br: mem.br,
    words: { ...mem.words },
    ai0: mem.ai0,
    ai: { ...(mem.ai ?? {}) },
    aq: { ...(mem.aq ?? {}) },
    analog,
    edgeFlags: { ...mem.edgeFlags },
    timers,
    counters,
  };
}

export function normalizeAddress(raw: string): string {
  return String(raw || '').trim().toUpperCase();
}

export interface ParsedBitAddress {
  kind: 'I' | 'Q' | 'M';
  byte: number;
  bit: number;
  canonical: string;
}

export function parseBitAddress(raw: string): ParsedBitAddress | null {
  const s = normalizeAddress(raw);
  const m = /^([IQM])(\d+)\.([0-7])$/.exec(s);
  if (!m) return null;
  const kind = m[1] as 'I' | 'Q' | 'M';
  const byte = parseInt(m[2], 10);
  const bit = parseInt(m[3], 10);
  if (!Number.isFinite(byte) || byte < 0 || byte > 65535) return null;
  return {
    kind,
    byte,
    bit,
    canonical: `${kind}${byte}.${bit}`,
  };
}

export function compareBitAddresses(a: string, b: string): number {
  const pa = parseBitAddress(a);
  const pb = parseBitAddress(b);
  if (!pa && !pb) return a.localeCompare(b);
  if (!pa) return 1;
  if (!pb) return -1;
  const rank = { I: 0, Q: 1, M: 2 };
  if (rank[pa.kind] !== rank[pb.kind]) return rank[pa.kind] - rank[pb.kind];
  if (pa.byte !== pb.byte) return pa.byte - pb.byte;
  return pa.bit - pb.bit;
}

export function toInt16(v: number): number {
  const t = Math.trunc(v) || 0;
  return ((((t + 32768) % 65536) + 65536) % 65536) - 32768;
}

export function bcdToInt(v: number): number {
  let n = Math.trunc(Math.abs(v));
  let out = 0;
  let mul = 1;
  if (n === 0) return 0;
  while (n > 0) {
    const d = n & 0xf;
    if (d > 9) return 0;
    out += d * mul;
    mul *= 10;
    n >>= 4;
  }
  return v < 0 ? -out : out;
}

export function intToBcd(v: number): number {
  let n = Math.trunc(Math.abs(v));
  let out = 0;
  let shift = 0;
  if (n === 0) return 0;
  while (n > 0) {
    out |= (n % 10) << shift;
    shift += 4;
    n = Math.trunc(n / 10);
  }
  return v < 0 ? -out : out;
}

export function parseS5T(str?: string, fallbackMs = 3000): number {
  if (!str) return fallbackMs;
  const s = String(str).trim().toUpperCase().replace(/^S5T#/, '');
  if (!s) return fallbackMs;
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  let total = 0;
  let found = false;
  const re = /(\d+(?:\.\d+)?)\s*(H|MS|M|S)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    found = true;
    const n = parseFloat(m[1]);
    if (m[2] === 'H') total += n * 3600000;
    else if (m[2] === 'MS') total += n;
    else if (m[2] === 'M') total += n * 60000;
    else total += n * 1000;
  }
  return found ? total : fallbackMs;
}

export function formatMsToS5T(ms: number): string {
  if (ms >= 60000 && ms % 60000 === 0) return `S5T#${ms / 60000}M`;
  if (ms >= 1000 && ms % 1000 === 0) return `S5T#${ms / 1000}S`;
  return `S5T#${Math.round(ms)}MS`;
}

export function getTimerTV(el: ElementNode): string {
  if (el.tv && el.tv.trim()) return normalizeAddress(el.tv);
  return formatMsToS5T(el.presetMs ?? 3000);
}

export function getTimerPresetMs(el: ElementNode): number {
  if (el.tv && el.tv.trim()) return Math.max(10, parseS5T(el.tv, el.presetMs ?? 3000));
  return Math.max(10, el.presetMs ?? 3000);
}

export function readBit(mem: PlcMemory, rawAddr: string): boolean {
  const addr = normalizeAddress(rawAddr);
  if (!addr) return false;
  if (addr === 'BR') return Boolean(mem.br);
  if (addr.startsWith('I')) return Boolean(mem.inputs[addr]);
  if (addr.startsWith('Q')) return Boolean(mem.outputs[addr]);
  if (addr.startsWith('M')) return Boolean(mem.markers[addr]);
  if (addr.startsWith('T')) return Boolean(mem.timers[addr]?.q);
  if (addr.startsWith('C')) return Boolean(mem.counters[addr]?.q);
  return false;
}

export function writeBit(mem: PlcMemory, rawAddr: string, val: boolean): void {
  const addr = normalizeAddress(rawAddr);
  if (!addr) return;
  if (addr === 'BR') {
    mem.br = val;
  } else if (addr.startsWith('Q')) {
    mem.outputs[addr] = val;
  } else if (addr.startsWith('M')) {
    mem.markers[addr] = val;
  } else if (addr.startsWith('I')) {
    mem.inputs[addr] = val;
  }
}

export function readNum(mem: PlcMemory, tok?: string): number {
  if (tok === undefined || tok === null) return 0;
  const s = String(tok).trim().toUpperCase();
  if (!s) return 0;
  if (/^[+-]?(\d+(\.\d*)?|\.\d+)(E[+-]?\d+)?$/.test(s)) return parseFloat(s);
  // MWn / MDn are separate slots in the words map; REALs live there as numbers.
  if (/^(MW|MD)\d+$/.test(s)) return mem.words[s] ?? 0;
  const aiMatch = /^(?:PIW|IW|AIW)(\d+)$/.exec(s);
  if (aiMatch) {
    const key = `PIW${aiMatch[1]}`;
    if (mem.ai && mem.ai[key] !== undefined) return mem.ai[key];
    return key === 'PIW0' ? mem.ai0 || 0 : 0;
  }
  const aqMatch = /^(?:PQW|QW|AQW)(\d+)$/.exec(s);
  if (aqMatch) return mem.aq?.[`PQW${aqMatch[1]}`] ?? 0;
  if (/^C\d+$/.test(s) && mem.counters[s]) return mem.counters[s].cv;
  if (/^T\d+$/.test(s) && mem.timers[s]) return Math.round(mem.timers[s].etMs / 100);
  return 0;
}

export function writeNum(mem: PlcMemory, tok: string | undefined, val: number): void {
  if (!tok) return;
  const s = String(tok).trim().toUpperCase();
  if (/^(MW|MD)\d+$/.test(s)) {
    const n = parseInt(s.slice(2), 10);
    if (n % 2 !== 0) return; // MW/MD addresses must be even
    mem.words[s] = val;
    return;
  }
  const aqMatch = /^(?:PQW|QW|AQW)(\d+)$/.exec(s);
  if (aqMatch) {
    if (!mem.aq) mem.aq = {};
    mem.aq[`PQW${aqMatch[1]}`] = Math.trunc(val);
  }
  // PIW/IW/AIW are inputs: writes are ignored.
}

export function isCoilType(type: ElementType): boolean {
  return (
    type === 'COIL' ||
    type === 'NCOIL' ||
    type === 'SET' ||
    type === 'RESET' ||
    type === 'MID' ||
    type === 'POS_COIL' ||
    type === 'NEG_COIL' ||
    type === 'SAVE' ||
    type === 'SP_COIL' ||
    type === 'SE_COIL' ||
    type === 'SD_COIL' ||
    type === 'SS_COIL' ||
    type === 'SF_COIL' ||
    type === 'SC_COIL' ||
    type === 'CU_COIL' ||
    type === 'CD_COIL' ||
    type === 'JMP' ||
    type === 'JMPN'
  );
}

export function isBlockType(type: ElementType): boolean {
  return (
    type === 'SR' ||
    type === 'RS' ||
    type === 'POS_BOX' ||
    type === 'NEG_BOX' ||
    type === 'S_PULSE' ||
    type === 'S_PEXT' ||
    type === 'S_ODT' ||
    type === 'S_ODTS' ||
    type === 'S_OFFDT' ||
    type === 'TON' ||
    type === 'TOF' ||
    type === 'TP' ||
    type === 'S_CU' ||
    type === 'S_CD' ||
    type === 'S_CUD' ||
    type === 'CTU' ||
    type === 'CTD' ||
    type.startsWith('CMP_') ||
    CONVERT_TYPES.includes(type) ||
    MATH_INT_TYPES.includes(type) ||
    MATH_REAL_TYPES.includes(type) ||
    type === 'MOVE' ||
    WORD_LOGIC_TYPES.includes(type) ||
    ANALOG_TYPES.includes(type)
  );
}

export function isContactType(type: ElementType): boolean {
  return type === 'NO' || type === 'NC' || type === 'NOT' || type === 'P' || type === 'N' || type === 'LBL';
}

export type BoxPinField = 'pinInRow' | 'pinSRow' | 'pinRRow' | 'pinCDRow';

export const ALL_PIN_FIELDS: readonly BoxPinField[] = [
  'pinInRow',
  'pinSRow',
  'pinRRow',
  'pinCDRow',
];

export interface BoxPinSpec {
  key: BoxPinKey;
  field: BoxPinField;
  /** Short pin label shown on the ladder block & editor tab (e.g. S, R1, IN, R, CU, CD, LD) */
  label: string;
  /** Human-readable pin role description */
  desc: string;
  /** True for the primary top input pin fed by preceding rung power when placed after other elements */
  isPrimary?: boolean;
}

export interface EmptyBranchTarget {
  branchId: string;
  legIndex: number;
}

export function getBoxPinSpecs(type: ElementType): BoxPinSpec[] {
  switch (type) {
    case 'SR':
      return [
        { key: 'S', field: 'pinSRow', label: 'S', desc: 'Set Logic', isPrimary: true },
        { key: 'R', field: 'pinRRow', label: 'R1', desc: 'Reset Logic (Dominant)' },
      ];
    case 'RS':
      return [
        { key: 'R', field: 'pinRRow', label: 'R', desc: 'Reset Logic', isPrimary: true },
        { key: 'S', field: 'pinSRow', label: 'S1', desc: 'Set Logic (Dominant)' },
      ];
    case 'S_PULSE':
    case 'S_PEXT':
    case 'S_ODT':
    case 'S_ODTS':
    case 'S_OFFDT':
      return [
        { key: 'S', field: 'pinSRow', label: 'S', desc: 'Start Input', isPrimary: true },
        { key: 'R', field: 'pinRRow', label: 'R', desc: 'Reset Logic' },
      ];
    case 'TON':
    case 'TOF':
    case 'TP':
      return [
        { key: 'IN', field: 'pinInRow', label: 'IN', desc: 'Timer Input', isPrimary: true },
        { key: 'R', field: 'pinRRow', label: 'R', desc: 'Reset Logic' },
      ];
    case 'S_CU':
      return [
        { key: 'CU', field: 'pinInRow', label: 'CU', desc: 'Count Up', isPrimary: true },
        { key: 'S', field: 'pinSRow', label: 'S', desc: 'Preset Set (PV)' },
        { key: 'R', field: 'pinRRow', label: 'R', desc: 'Reset Logic' },
      ];
    case 'S_CD':
      return [
        { key: 'CD', field: 'pinCDRow', label: 'CD', desc: 'Count Down', isPrimary: true },
        { key: 'S', field: 'pinSRow', label: 'S', desc: 'Preset Set (PV)' },
        { key: 'R', field: 'pinRRow', label: 'R', desc: 'Reset Logic' },
      ];
    case 'S_CUD':
      return [
        { key: 'CU', field: 'pinInRow', label: 'CU', desc: 'Count Up', isPrimary: true },
        { key: 'CD', field: 'pinCDRow', label: 'CD', desc: 'Count Down' },
        { key: 'S', field: 'pinSRow', label: 'S', desc: 'Preset Set (PV)' },
        { key: 'R', field: 'pinRRow', label: 'R', desc: 'Reset Logic' },
      ];
    case 'CTU':
      return [
        { key: 'CU', field: 'pinInRow', label: 'CU', desc: 'Count Up', isPrimary: true },
        { key: 'R', field: 'pinRRow', label: 'R', desc: 'Reset Logic' },
      ];
    case 'CTD':
      return [
        { key: 'CD', field: 'pinCDRow', label: 'CD', desc: 'Count Down', isPrimary: true },
        { key: 'LD', field: 'pinRRow', label: 'LD', desc: 'Load Preset (PV)' },
      ];
    default:
      return [];
  }
}

export function isMultiPinBoxType(type: ElementType): boolean {
  return getBoxPinSpecs(type).length > 0;
}

export function getBoxPinSpec(type: ElementType, pin: BoxPinKey): BoxPinSpec | undefined {
  return getBoxPinSpecs(type).find((s) => s.key === pin);
}

export function getBoxPinField(type: ElementType, pin: BoxPinKey): BoxPinField {
  const spec = getBoxPinSpec(type, pin);
  if (spec) return spec.field;
  if (pin === 'IN' || pin === 'CU') return 'pinInRow';
  if (pin === 'CD') return 'pinCDRow';
  if (pin === 'S') return 'pinSRow';
  return 'pinRRow';
}

export function getBoxPinLabel(type: ElementType, pin: BoxPinKey): string {
  return getBoxPinSpec(type, pin)?.label ?? pin;
}

export function getBoxPinRow(el: ElementNode, pin: BoxPinKey): LadderNode[] {
  const field = getBoxPinField(el.type, pin);
  return el[field] ?? [];
}

function hasAnyPinRow(el: ElementNode): boolean {
  return (
    el.pinInRow !== undefined ||
    el.pinSRow !== undefined ||
    el.pinRRow !== undefined ||
    el.pinCDRow !== undefined
  );
}

function mapAllPinRowLists(
  el: ElementNode,
  fn: (row: LadderNode[]) => LadderNode[]
): ElementNode {
  if (!hasAnyPinRow(el)) return el;
  return {
    ...el,
    ...(el.pinInRow !== undefined ? { pinInRow: fn(el.pinInRow) } : {}),
    ...(el.pinSRow !== undefined ? { pinSRow: fn(el.pinSRow) } : {}),
    ...(el.pinRRow !== undefined ? { pinRRow: fn(el.pinRRow) } : {}),
    ...(el.pinCDRow !== undefined ? { pinCDRow: fn(el.pinCDRow) } : {}),
  };
}

function evalPinConfig(mem: PlcMemory, pin?: Pin2Config): boolean {
  if (!pin || !pin.address) return false;
  const bitVal = readBit(mem, pin.address);
  return pin.contactType === 'NC' ? !bitVal : bitVal;
}

type TimerMode = 'PULSE' | 'PEXT' | 'ODT' | 'ODTS' | 'OFFDT' | 'TP';

function runTimerLogic(
  mem: PlcMemory,
  mode: TimerMode,
  tAddr: string,
  ptMs: number,
  rst: boolean,
  powerIn: boolean,
  dtMs: number
): { q: boolean; etMs: number; ptMs: number } {
  const addr = normalizeAddress(tAddr) || 'T0';
  const t =
    mem.timers[addr] ??
    (mem.timers[addr] = {
      inPrev: false,
      etMs: 0,
      ptMs,
      q: false,
      running: false,
      latched: false,
    });
  t.ptMs = ptMs;
  const rising = powerIn && !t.inPrev;

  if (rst) {
    t.etMs = 0;
    t.q = false;
    t.running = false;
    t.latched = false;
  } else if (mode === 'ODT') {
    if (powerIn) {
      t.etMs = Math.min(ptMs, t.etMs + dtMs);
      t.q = t.etMs >= ptMs;
      t.running = !t.q;
    } else {
      t.etMs = 0;
      t.q = false;
      t.running = false;
    }
  } else if (mode === 'ODTS') {
    // Retentive on-delay: must NOT restart on a second rising edge while already latched
    if (rising && !t.latched) {
      t.latched = true;
      t.etMs = 0;
    }
    if (t.latched) {
      t.etMs = Math.min(ptMs, t.etMs + dtMs);
      if (t.etMs >= ptMs) t.q = true;
      t.running = !t.q;
    }
  } else if (mode === 'OFFDT') {
    if (powerIn) {
      t.q = true;
      t.etMs = 0;
      t.running = false;
    } else if (t.q) {
      t.running = true;
      t.etMs += dtMs;
      if (t.etMs >= ptMs) {
        t.q = false;
        t.running = false;
        t.etMs = ptMs;
      }
    }
  } else if (mode === 'PULSE') {
    // Classic S_PULSE: Q=1 for TV after rising edge; input 0 cuts pulse short
    if (rising) {
      t.running = true;
      t.etMs = 0;
      t.q = true;
    }
    if (!powerIn) {
      t.running = false;
      t.q = false;
      t.etMs = 0;
    } else if (t.running) {
      t.etMs += dtMs;
      if (t.etMs >= ptMs) {
        t.q = false;
        t.running = false;
        t.etMs = ptMs;
      }
    }
  } else if (mode === 'PEXT') {
    // Classic S_PEXT: extended pulse, retriggerable on each rising edge, input 0 does NOT cut short
    if (rising) {
      t.running = true;
      t.etMs = 0;
      t.q = true;
    }
    if (t.running) {
      t.etMs += dtMs;
      if (t.etMs >= ptMs) {
        t.q = false;
        t.running = false;
        t.etMs = ptMs;
      }
    }
  } else if (mode === 'TP') {
    // IEC TP: non-retriggerable pulse of PT after rising edge
    if (rising && !t.running) {
      t.running = true;
      t.etMs = 0;
      t.q = true;
    }
    if (t.running) {
      t.etMs += dtMs;
      if (t.etMs >= ptMs) {
        t.q = false;
        t.running = false;
        t.etMs = ptMs;
      }
    }
  }

  t.inPrev = powerIn;
  return { q: t.q, etMs: t.etMs, ptMs };
}

function findLabelNetworkIndex(networks: Network[], rawLabel: string): number {
  const L = normalizeAddress(rawLabel);
  if (!L) return -1;

  const hasLabelNode = (nodes: LadderNode[]): boolean => {
    for (const node of nodes) {
      if (node.kind === 'ELEMENT') {
        if (node.type === 'LBL' && normalizeAddress(node.address) === L) return true;
        for (const f of ALL_PIN_FIELDS) {
          const row = node[f];
          if (row && hasLabelNode(row)) return true;
        }
      } else if (node.branches.some((leg) => hasLabelNode(leg))) {
        return true;
      }
    }
    return false;
  };

  for (let i = 0; i < networks.length; i++) {
    const nw = networks[i];
    const t = nw.title.trim().toUpperCase();
    if (t === L || t.startsWith(`${L} `) || t.startsWith(`${L}:`)) return i;
    if (hasLabelNode(nw.nodes)) return i;
  }
  return -1;
}

/**
 * Evaluates a complete PLC scan cycle (OB1) across all networks with exact
 * SIMATIC S7-300/400 & IEC semantics matching PLC_Simulator_fixed_1___1.html (v11).
 */
export function evaluateProgram(
  networks: Network[],
  prevMem: PlcMemory,
  dtMs: number,
  isRunning: boolean
): EvaluationResult {
  const mem = cloneMemory(prevMem);
  const nodePower: Record<string, NodePowerState> = {};
  const branchLegPower: Record<string, { powerIn: boolean; powerOut: boolean }> = {};
  const networkPowerOut: Record<string, boolean> = {};
  let divZero = false;
  let jumpLoop = false;

  if (!isRunning) {
    // In STOP mode, physical outputs Q and BR de-energize to 0
    for (const k of Object.keys(mem.outputs)) {
      mem.outputs[k] = false;
    }
    mem.br = false;
    return { memory: mem, nodePower, branchLegPower, networkPowerOut };
  }

  let jumpToNetwork = -1;

  const evalElement = (
    el: ElementNode,
    powerIn: boolean,
    fromLeftRail: boolean
  ): boolean => {
    const addr = normalizeAddress(el.address);
    let powerOut = powerIn;
    let pinInPower: boolean | undefined;
    let pin2Power: boolean | undefined;
    let pinSPower: boolean | undefined;
    let pinRPower: boolean | undefined;
    let pinCDPower: boolean | undefined;
    let active: boolean | undefined;
    let etMs: number | undefined;
    let ptMs: number | undefined;
    let cv: number | undefined;
    let outVal: number | undefined;
    let in1Val: number | undefined;
    let in2Val: number | undefined;
    let errorVal: boolean | undefined;

    const evalPrimaryPinRow = (row: LadderNode[] | undefined): boolean => {
      if (row === undefined) return powerIn;
      if (row.length > 0) return evalSeries(row, powerIn, fromLeftRail);
      // Empty primary pin at bare 24V rail evaluates to false (unconnected = 0);
      // if preceded by rung logic (e.g., after an SR or inside a branch after a contact),
      // pass that preceding rung power into the pin.
      return fromLeftRail ? false : powerIn;
    };

    const evalSecondaryPinRow = (
      row: LadderNode[] | undefined,
      legacyPin?: Pin2Config
    ): boolean => {
      if (row !== undefined) {
        return row.length > 0 ? evalSeries(row, true, true) : false;
      }
      return evalPinConfig(mem, legacyPin);
    };

    switch (el.type) {
      case 'NO': {
        const bit = readBit(mem, addr);
        active = bit;
        powerOut = powerIn && bit;
        break;
      }
      case 'NC': {
        const bit = readBit(mem, addr);
        active = !bit;
        powerOut = powerIn && !bit;
        break;
      }
      case 'NOT': {
        active = !powerIn;
        powerOut = !powerIn;
        break;
      }
      case 'LBL': {
        active = powerIn;
        powerOut = powerIn;
        break;
      }
      case 'P': {
        const edgeKey = el.edgeBit ? normalizeAddress(el.edgeBit) : `EDGE_${el.id}`;
        const prev = el.edgeBit ? readBit(mem, edgeKey) : Boolean(mem.edgeFlags[edgeKey]);
        const rising = powerIn && !prev;
        if (el.edgeBit) writeBit(mem, edgeKey, powerIn);
        else mem.edgeFlags[edgeKey] = powerIn;
        active = rising;
        powerOut = rising;
        break;
      }
      case 'N': {
        const edgeKey = el.edgeBit ? normalizeAddress(el.edgeBit) : `EDGE_${el.id}`;
        const prev = el.edgeBit ? readBit(mem, edgeKey) : Boolean(mem.edgeFlags[edgeKey]);
        const falling = !powerIn && prev;
        if (el.edgeBit) writeBit(mem, edgeKey, powerIn);
        else mem.edgeFlags[edgeKey] = powerIn;
        active = falling;
        powerOut = falling;
        break;
      }
      case 'POS_BOX':
      case 'NEG_BOX': {
        // S7 POS/NEG Box: checks rising/falling edge of IN operand (addr), stored in edgeBit (mem)
        const cur = readBit(mem, addr);
        const mBit = el.edgeBit ? normalizeAddress(el.edgeBit) : '';
        const prev = mBit ? readBit(mem, mBit) : Boolean(mem.edgeFlags[`box_${el.id}`]);
        const hit = el.type === 'POS_BOX' ? cur && !prev : !cur && prev;
        if (mBit) writeBit(mem, mBit, cur);
        else mem.edgeFlags[`box_${el.id}`] = cur;
        powerOut = powerIn && hit;
        active = powerOut;
        break;
      }
      case 'MID': {
        // Midline output --(#)-- writes current RLO to addr and passes RLO through unchanged
        writeBit(mem, addr, powerIn);
        active = powerIn;
        powerOut = powerIn;
        break;
      }
      case 'SAVE': {
        // Save RLO into BR bit, passes RLO through
        mem.br = powerIn;
        active = powerIn;
        powerOut = powerIn;
        break;
      }
      case 'COIL': {
        writeBit(mem, addr, powerIn);
        active = powerIn;
        powerOut = powerIn;
        break;
      }
      case 'NCOIL': {
        writeBit(mem, addr, !powerIn);
        active = !powerIn;
        powerOut = powerIn;
        break;
      }
      case 'SET': {
        if (powerIn) writeBit(mem, addr, true);
        active = readBit(mem, addr);
        powerOut = powerIn;
        break;
      }
      case 'RESET': {
        if (powerIn) writeBit(mem, addr, false);
        active = readBit(mem, addr);
        powerOut = powerIn;
        break;
      }
      case 'POS_COIL':
      case 'NEG_COIL': {
        // Edge coil --(P)-- / --(N)--: edgeBit stores prev RLO, writes pulse to addr
        const mBit = el.edgeBit ? normalizeAddress(el.edgeBit) : '';
        const fallbackKey = `coil_${addr}_${el.id}`;
        const prev = mBit ? readBit(mem, mBit) : Boolean(mem.edgeFlags[fallbackKey]);
        const out = el.type === 'POS_COIL' ? powerIn && !prev : !powerIn && prev;
        if (mBit) writeBit(mem, mBit, powerIn);
        else mem.edgeFlags[fallbackKey] = powerIn;
        writeBit(mem, addr, out);
        active = out;
        powerOut = out;
        break;
      }
      case 'SR': {
        // Classic SIMATIC S7-300/400 SR: SET first, then RESET -> RESET dominant
        const sIn = evalPrimaryPinRow(el.pinSRow);
        const r1In = evalSecondaryPinRow(el.pinRRow, el.pin2);
        pinInPower = sIn;
        pinSPower = sIn;
        pinRPower = r1In;
        pin2Power = r1In;
        let state = readBit(mem, addr);
        if (sIn) state = true;
        if (r1In) state = false;
        writeBit(mem, addr, state);
        active = state;
        powerOut = state;
        break;
      }
      case 'RS': {
        // Classic SIMATIC S7-300/400 RS: RESET first, then SET -> SET dominant
        const rIn = evalPrimaryPinRow(el.pinRRow);
        const s1In = evalSecondaryPinRow(el.pinSRow, el.pin2);
        pinInPower = rIn;
        pinRPower = rIn;
        pinSPower = s1In;
        pin2Power = s1In;
        let state = readBit(mem, addr);
        if (rIn) state = false;
        if (s1In) state = true;
        writeBit(mem, addr, state);
        active = state;
        powerOut = state;
        break;
      }
      // Classic S5 Timers & IEC Timers
      case 'S_PULSE':
      case 'S_PEXT':
      case 'S_ODT':
      case 'S_ODTS':
      case 'S_OFFDT':
      case 'TON':
      case 'TOF':
      case 'TP':
      case 'SP_COIL':
      case 'SE_COIL':
      case 'SD_COIL':
      case 'SS_COIL':
      case 'SF_COIL': {
        const modeMap: Record<string, TimerMode> = {
          S_PULSE: 'PULSE',
          SP_COIL: 'PULSE',
          S_PEXT: 'PEXT',
          SE_COIL: 'PEXT',
          S_ODT: 'ODT',
          SD_COIL: 'ODT',
          TON: 'ODT',
          S_ODTS: 'ODTS',
          SS_COIL: 'ODTS',
          S_OFFDT: 'OFFDT',
          SF_COIL: 'OFFDT',
          TOF: 'OFFDT',
          TP: 'TP',
        };
        const mode = modeMap[el.type] || 'ODT';
        const isCoilTimer = S5_TIMER_COIL_TYPES.includes(el.type);
        const isS5Box = S5_TIMER_BOX_TYPES.includes(el.type);
        const isIECBox = IEC_TIMER_TYPES.includes(el.type);

        const timerIn = isS5Box
          ? evalPrimaryPinRow(el.pinSRow)
          : isIECBox
            ? evalPrimaryPinRow(el.pinInRow)
            : powerIn;
        const rst = isCoilTimer ? false : evalSecondaryPinRow(el.pinRRow, el.pin2);

        pinInPower = timerIn;
        if (isS5Box) pinSPower = timerIn;
        if (!isCoilTimer) {
          pinRPower = rst;
          pin2Power = rst;
        }

        const preset = getTimerPresetMs(el);
        const res = runTimerLogic(mem, mode, addr, preset, rst, timerIn, dtMs);
        active = res.q;
        etMs = res.etMs;
        ptMs = res.ptMs;
        powerOut = res.q;
        break;
      }
      // Classic S5 Counters & IEC Counters
      case 'S_CU':
      case 'S_CD':
      case 'S_CUD':
      case 'SC_COIL':
      case 'CU_COIL':
      case 'CD_COIL':
      case 'CTU':
      case 'CTD': {
        const cAddr = addr || 'C0';
        const pv = Math.max(0, Math.min(999, el.presetValue ?? 5));
        const c =
          mem.counters[cAddr] ??
          (mem.counters[cAddr] = {
            cuPrev: false,
            cdPrev: false,
            sPrev: false,
            cv: 0,
            pv,
            q: false,
          });
        c.pv = pv;

        const isIEC = el.type === 'CTU' || el.type === 'CTD';
        const isDown = el.type === 'S_CD' || el.type === 'CD_COIL' || el.type === 'CTD';
        const isCoilCounter = S5_COUNTER_COIL_TYPES.includes(el.type);
        const rst = isCoilCounter ? false : evalSecondaryPinRow(el.pinRRow, el.pin2);
        if (!isCoilCounter) {
          pinRPower = rst;
          pin2Power = rst;
        }

        if (isIEC) {
          const trigIn =
            el.type === 'CTU'
              ? evalPrimaryPinRow(el.pinInRow)
              : evalPrimaryPinRow(el.pinCDRow);
          pinInPower = trigIn;
          if (el.type === 'CTD') pinCDPower = trigIn;

          if (rst) {
            c.cv = isDown ? pv : 0;
          } else {
            if (el.type === 'CTU' && trigIn && !c.cuPrev) {
              c.cv = Math.min(999, c.cv + 1);
            }
            if (el.type === 'CTD' && trigIn && !c.cdPrev) {
              c.cv = Math.max(0, c.cv - 1);
            }
          }
          c.cuPrev = trigIn;
          c.cdPrev = trigIn;
          c.q = isDown ? c.cv === 0 : c.cv >= pv;
        } else {
          // Classic S7-300/400 counters: Q = 1 when CV > 0; S presets PV on rising edge; R resets CV to 0
          const isS5Box = S5_COUNTER_BOX_TYPES.includes(el.type);
          const sIn =
            el.type === 'SC_COIL'
              ? powerIn
              : evalSecondaryPinRow(el.pinSRow, el.pinS);
          if (isS5Box) pinSPower = sIn;
          const sRising = sIn && !c.sPrev;

          const cuIn =
            el.type === 'S_CU' || el.type === 'S_CUD'
              ? evalPrimaryPinRow(el.pinInRow)
              : el.type === 'CU_COIL'
                ? powerIn
                : false;
          const cdIn =
            el.type === 'S_CD'
              ? evalPrimaryPinRow(el.pinCDRow)
              : el.type === 'S_CUD'
                ? evalSecondaryPinRow(el.pinCDRow, el.pinCD)
                : el.type === 'CD_COIL'
                  ? powerIn
                  : false;

          if (el.type === 'S_CU' || el.type === 'S_CUD') pinInPower = cuIn;
          if (el.type === 'S_CD') {
            pinInPower = cdIn;
            pinCDPower = cdIn;
          }
          if (el.type === 'S_CUD') pinCDPower = cdIn;

          const cuRising = cuIn && !c.cuPrev;
          const cdRising = cdIn && !c.cdPrev;

          if (rst) {
            c.cv = 0;
          } else if (sRising) {
            c.cv = pv;
          } else {
            if (cuRising) c.cv = Math.min(999, c.cv + 1);
            if (cdRising) c.cv = Math.max(0, c.cv - 1);
          }
          c.sPrev = sIn;
          c.cuPrev = cuIn;
          c.cdPrev = cdIn;
          c.q = c.cv > 0;
        }

        active = c.q;
        cv = c.cv;
        powerOut = c.q;
        break;
      }
      // Comparators (INT 16-bit signed)
      case 'CMP_EQ':
      case 'CMP_NE':
      case 'CMP_GT':
      case 'CMP_LT':
      case 'CMP_GE':
      case 'CMP_LE': {
        const a = toInt16(readNum(mem, el.in1));
        const b = toInt16(readNum(mem, el.in2));
        in1Val = a;
        in2Val = b;
        let ok = false;
        if (el.type === 'CMP_EQ') ok = a === b;
        else if (el.type === 'CMP_NE') ok = a !== b;
        else if (el.type === 'CMP_GT') ok = a > b;
        else if (el.type === 'CMP_LT') ok = a < b;
        else if (el.type === 'CMP_GE') ok = a >= b;
        else if (el.type === 'CMP_LE') ok = a <= b;
        powerOut = powerIn && ok;
        active = powerOut;
        break;
      }
      // Converters & MOVE
      case 'MOVE':
      case 'INV_I':
      case 'NEG_I':
      case 'BCD_I':
      case 'I_BCD': {
        const a = readNum(mem, el.in1);
        in1Val = a;
        if (powerIn) {
          let r = a;
          if (el.type === 'INV_I') r = toInt16(~Math.trunc(a));
          else if (el.type === 'NEG_I') r = toInt16(-Math.trunc(a));
          else if (el.type === 'BCD_I') r = bcdToInt(a);
          else if (el.type === 'I_BCD') r = intToBcd(a);
          writeNum(mem, el.out, r);
        }
        outVal = readNum(mem, el.out);
        active = powerIn;
        powerOut = powerIn;
        break;
      }
      // Math Integer & Real
      case 'ADD_I':
      case 'SUB_I':
      case 'MUL_I':
      case 'DIV_I':
      case 'ADD_R':
      case 'SUB_R':
      case 'MUL_R':
      case 'DIV_R': {
        const a = readNum(mem, el.in1);
        const b = readNum(mem, el.in2);
        in1Val = a;
        in2Val = b;
        if (powerIn) {
          let r = 0;
          if (el.type.startsWith('ADD')) r = a + b;
          else if (el.type.startsWith('SUB')) r = a - b;
          else if (el.type.startsWith('MUL')) r = a * b;
          else if (el.type.startsWith('DIV')) {
            if (b === 0) {
              divZero = true;
              r = 0;
            } else {
              r = el.type.endsWith('_I') ? Math.trunc(a / b) : a / b;
            }
          }
          if (el.type.endsWith('_I')) r = toInt16(r);
          writeNum(mem, el.out, r);
        }
        outVal = readNum(mem, el.out);
        active = powerIn;
        powerOut = powerIn;
        break;
      }
      // Word Logic & Shift (16-bit)
      case 'WAND_W':
      case 'WOR_W':
      case 'WXOR_W':
      case 'SHL_W':
      case 'SHR_W': {
        const a = Math.trunc(readNum(mem, el.in1));
        const b = Math.trunc(readNum(mem, el.in2));
        in1Val = a;
        in2Val = b;
        if (powerIn) {
          let r = 0;
          if (el.type === 'WAND_W') r = (a & b) & 0xffff;
          else if (el.type === 'WOR_W') r = (a | b) & 0xffff;
          else if (el.type === 'WXOR_W') r = (a ^ b) & 0xffff;
          else if (el.type === 'SHL_W') r = b < 0 || b >= 16 ? 0 : (a << b) & 0xffff;
          else if (el.type === 'SHR_W') r = b < 0 || b >= 16 ? 0 : (a >>> b) & 0xffff;
          writeNum(mem, el.out, r);
        }
        outVal = readNum(mem, el.out);
        active = powerIn;
        powerOut = powerIn;
        break;
      }
      // Analog function blocks: EN = rung powerIn, ENO = powerOut.
      // Per-instance state lives in mem.analog[el.id]; outputs are written
      // only while enabled (HYSTERESIS Q and TOTALIZER total are held, and a
      // TOTALIZER reset bit is honoured even while disabled).
      case 'SCALE':
      case 'UNSCALE':
      case 'LIMIT':
      case 'FILTER':
      case 'RAMP':
      case 'HYSTERESIS':
      case 'PID':
      case 'AVG':
      case 'TOTALIZER': {
        const par = getAnalogParams(el);
        if (!mem.analog) mem.analog = {};
        const st = mem.analog[el.id] ?? (mem.analog[el.id] = createAnalogState());
        const en = powerIn;
        const dtSec = Math.max(0, dtMs) / 1000;
        const clamp = (v: number, a: number, b: number) =>
          Math.min(Math.max(a, b), Math.max(Math.min(a, b), v));
        const input = readNum(mem, el.in1);
        in1Val = input;
        if (el.type === 'PID') in2Val = readNum(mem, el.in2);

        // TOTALIZER reset bit works independently of EN.
        const resetActive =
          el.type === 'TOTALIZER' &&
          Boolean(par.resetAddr && readBit(mem, par.resetAddr));
        if (resetActive) {
          st.total = 0;
          writeNum(mem, el.out, 0);
        }

        if (!en) {
          // ENO off; SCALE/UNSCALE error bit is cleared while disabled.
          if (el.type === 'SCALE' || el.type === 'UNSCALE') {
            st.error = false;
            if (addr) writeBit(mem, addr, false);
            errorVal = false;
          }
          active = el.type === 'HYSTERESIS' ? st.q : false;
          outVal =
            el.type === 'HYSTERESIS' ? (st.q ? 1 : 0) : readNum(mem, el.out);
          powerOut = false;
          break;
        }

        let result: number | undefined;
        switch (el.type) {
          case 'SCALE': {
            // FC105: raw INT -> REAL between LO_LIM/HI_LIM.
            const lo = par.lo ?? 0;
            const hi = par.hi ?? 100;
            const raw = input;
            st.error = par.bipolar
              ? raw > ANALOG_RAW_OVERRANGE || raw < -ANALOG_RAW_OVERRANGE
              : raw < ANALOG_WIRE_BREAK_RAW || raw > ANALOG_RAW_OVERRANGE;
            const frac = par.bipolar
              ? (raw + ANALOG_RAW_NOMINAL) / (2 * ANALOG_RAW_NOMINAL)
              : raw / ANALOG_RAW_NOMINAL;
            // Output is clamped to the LO_LIM..HI_LIM band (no extrapolation
            // into the overrange area); the error bit flags wire-break/overrange.
            result = clamp(lo + frac * (hi - lo), lo, hi);
            if (addr) writeBit(mem, addr, st.error);
            errorVal = st.error;
            break;
          }
          case 'UNSCALE': {
            // FC106: REAL -> raw INT (typically PQWn), clamped, error if the
            // input lies outside LO_LIM..HI_LIM.
            const lo = par.lo ?? 0;
            const hi = par.hi ?? 100;
            st.error = input < Math.min(lo, hi) || input > Math.max(lo, hi);
            const frac = hi === lo ? 0 : clamp((input - lo) / (hi - lo), 0, 1);
            result = Math.round(
              par.bipolar
                ? -ANALOG_RAW_NOMINAL + frac * 2 * ANALOG_RAW_NOMINAL
                : frac * ANALOG_RAW_NOMINAL
            );
            if (addr) writeBit(mem, addr, st.error);
            errorVal = st.error;
            break;
          }
          case 'LIMIT': {
            const mn = par.mn ?? par.lo ?? 0;
            const mx = par.mx ?? par.hi ?? 100;
            result = clamp(input, mn, mx);
            break;
          }
          case 'FILTER': {
            // First-order lag (PT1): y += (1 - exp(-dt/tau)) * (x - y)
            const tauMs = par.tauMs ?? 1000;
            if (tauMs <= 0) {
              st.value = input;
            } else if (dtMs > 0) {
              const alpha = 1 - Math.exp(-dtMs / tauMs);
              st.value += alpha * (input - st.value);
            }
            result = st.value;
            break;
          }
          case 'RAMP': {
            const up = Math.max(0, par.rateUp ?? 10) * dtSec;
            const down = Math.max(0, par.rateDown ?? 10) * dtSec;
            if (input > st.value) st.value = Math.min(input, st.value + up);
            else if (input < st.value) st.value = Math.max(input, st.value - down);
            result = st.value;
            break;
          }
          case 'HYSTERESIS': {
            const hi = par.hi ?? 80;
            const lo = par.lo ?? 20;
            if (input >= hi) st.q = true;
            else if (input <= lo) st.q = false;
            if (addr) writeBit(mem, addr, st.q);
            result = st.q ? 1 : 0;
            break;
          }
          case 'PID': {
            // CONT_C style: in1 = SP, in2 = PV, out = 0..100 % (lo/hi limits).
            const sp = input;
            const pv = in2Val ?? 0;
            const kp = par.kp ?? 1;
            const tiMs = par.tiMs ?? 0;
            const tdMs = par.tdMs ?? 0;
            const outLo = par.lo ?? 0;
            const outHi = par.hi ?? 100;
            if (!st.initialized) {
              st.prevPv = pv;
              st.initialized = true;
            }
            const err = sp - pv;
            const pTerm = kp * err;
            // Derivative on PV (no setpoint kick).
            const dTerm =
              tdMs > 0 && dtSec > 0
                ? -kp * (tdMs / 1000) * ((pv - st.prevPv) / dtSec)
                : 0;
            if (par.manual) {
              result = clamp(par.manualValue ?? 0, outLo, outHi);
              // Bumpless transfer: preset the integrator so auto resumes
              // from the manual output.
              if (tiMs > 0 && kp !== 0) {
                st.integral = ((result - pTerm) * (tiMs / 1000)) / kp;
              }
            } else {
              const prevIntegral = st.integral;
              if (tiMs > 0) st.integral += err * dtSec;
              const iTerm =
                tiMs > 0 ? kp * (1000 / tiMs) * st.integral : 0;
              const rawOut = pTerm + iTerm + dTerm;
              result = clamp(rawOut, outLo, outHi);
              // Anti-windup (conditional integration): do not keep winding
              // the integrator further into saturation.
              if (
                tiMs > 0 &&
                ((rawOut > Math.max(outLo, outHi) && err > 0) ||
                  (rawOut < Math.min(outLo, outHi) && err < 0))
              ) {
                st.integral = prevIntegral;
              }
            }
            st.prevPv = pv;
            st.value = result;
            break;
          }
          case 'AVG': {
            const n = Math.max(1, Math.min(1000, Math.trunc(par.samples ?? 10)));
            st.buffer.push(input);
            while (st.buffer.length > n) st.buffer.shift();
            result =
              st.buffer.reduce((acc, v) => acc + v, 0) / st.buffer.length;
            st.value = result;
            break;
          }
          case 'TOTALIZER': {
            if (!resetActive) {
              const secPerUnit =
                par.unit === 's' ? 1 : par.unit === 'min' ? 60 : 3600;
              st.total += (input * dtSec) / secPerUnit;
            }
            result = st.total;
            break;
          }
        }

        if (el.type === 'HYSTERESIS') {
          // Bit output is `address`; a numeric out operand is optional.
          if (el.out) writeNum(mem, el.out, result ?? 0);
          active = st.q;
          outVal = result;
          powerOut = en && st.q;
        } else {
          if (result !== undefined) writeNum(mem, el.out, result);
          active = true;
          outVal = readNum(mem, el.out);
          powerOut = en;
        }
        st.initialized = true;
        break;
      }
      // Jumps
      case 'JMP':
      case 'JMPN': {
        const take = el.type === 'JMP' ? powerIn : !powerIn;
        if (take) {
          jumpToNetwork = findLabelNetworkIndex(networks, addr);
        }
        active = take;
        powerOut = powerIn;
        break;
      }
    }

    nodePower[el.id] = {
      powerIn,
      powerOut,
      pinInPower,
      pin2Power,
      pinSPower,
      pinRPower,
      pinCDPower,
      active,
      etMs,
      ptMs,
      cv,
      outVal,
      in1Val,
      in2Val,
      error: errorVal,
    };
    return powerOut;
  };

  const evalSeries = (
    nodes: LadderNode[],
    powerIn: boolean,
    fromLeftRail = true
  ): boolean => {
    let currentPower = powerIn;
    let atRail = fromLeftRail;
    for (const node of nodes) {
      if (node.kind === 'ELEMENT') {
        currentPower = evalElement(node, currentPower, atRail);
        atRail = false;
      } else {
        const isBranchClosed = node.closed !== false;
        let mergedOut = false;
        let hasAnyNodes = false;
        node.branches.forEach((leg, legIdx) => {
          const legHasNodes = leg.length > 0;
          if (!isBranchClosed && legIdx > 0) {
            // An unclosed parallel branch leg is NOT connected back into the rung/pin row
            // and must NOT energize anything or contribute to RLO until the user closes it.
            branchLegPower[`${node.id}:${legIdx}`] = {
              powerIn: currentPower,
              powerOut: false,
            };
            return;
          }
          // An empty branch leg has NO effect on RLO (must not short-circuit OR branch to true)
          const legOut = legHasNodes ? evalSeries(leg, currentPower, atRail) : false;
          if (legHasNodes) hasAnyNodes = true;
          branchLegPower[`${node.id}:${legIdx}`] = {
            powerIn: currentPower,
            powerOut: legOut,
          };
          if (legOut) mergedOut = true;
        });
        const branchOut = hasAnyNodes ? mergedOut : false;
        nodePower[node.id] = { powerIn: currentPower, powerOut: branchOut };
        currentPower = branchOut;
        if (hasAnyNodes) atRail = false;
      }
    }
    return currentPower;
  };

  let backJumpCount = 0;
  for (let nIdx = 0; nIdx < networks.length; nIdx++) {
    const net = networks[nIdx];
    jumpToNetwork = -1;
    const out = evalSeries(net.nodes, true, true);
    networkPowerOut[net.id] = out;

    if (jumpToNetwork >= 0 && jumpToNetwork !== nIdx) {
      if (jumpToNetwork < nIdx) {
        backJumpCount += 1;
        if (backJumpCount > 20) {
          jumpLoop = true;
          break;
        }
      }
      nIdx = jumpToNetwork - 1;
    }
  }

  return { memory: mem, nodePower, branchLegPower, networkPowerOut, divZero, jumpLoop };
}

/* ============================================================================
 * Smart Default Operand Allocation & Recursive Ladder AST Helpers
 * ==========================================================================*/

function collectUsedOperands(networks: Network[]) {
  const mems = new Set<string>();
  const addrs = new Set<string>();
  const timers = new Set<string>();
  const counters = new Set<string>();

  const walk = (nodes: LadderNode[]) => {
    for (const node of nodes) {
      if (node.kind === 'ELEMENT') {
        if (node.edgeBit) mems.add(normalizeAddress(node.edgeBit));
        if (node.analog?.resetAddr) {
          mems.add(normalizeAddress(node.analog.resetAddr));
          addrs.add(normalizeAddress(node.analog.resetAddr));
        }
        if (node.address) {
          const a = normalizeAddress(node.address);
          addrs.add(a);
          if (/^T\d+$/.test(a)) timers.add(a);
          if (/^C\d+$/.test(a)) counters.add(a);
        }
        for (const f of ALL_PIN_FIELDS) {
          const row = node[f];
          if (row) walk(row);
        }
      } else {
        node.branches.forEach(walk);
      }
    }
  };
  networks.forEach((n) => walk(n.nodes));
  return { mems, addrs, timers, counters };
}

export function extractProgramBitAddresses(networks: Network[]): string[] {
  const found = new Set<string>();
  const addIfBit = (raw?: string) => {
    if (!raw) return;
    const parsed = parseBitAddress(raw);
    if (parsed) found.add(parsed.canonical);
  };
  const walk = (nodes: LadderNode[]) => {
    for (const node of nodes) {
      if (node.kind === 'ELEMENT') {
        addIfBit(node.address);
        addIfBit(node.edgeBit);
        addIfBit(node.analog?.resetAddr);
        addIfBit(node.pin2?.address);
        addIfBit(node.pinS?.address);
        addIfBit(node.pinCD?.address);
        for (const f of ALL_PIN_FIELDS) {
          const row = node[f];
          if (row) walk(row);
        }
      } else {
        node.branches.forEach(walk);
      }
    }
  };
  networks.forEach((n) => walk(n.nodes));
  return Array.from(found).sort(compareBitAddresses);
}

function nextFreeEdgeBit(networks: Network[]): string {
  const { mems, addrs } = collectUsedOperands(networks);
  for (let byte = 1; byte <= 3; byte++) {
    for (let bit = 0; bit <= 7; bit++) {
      const cand = `M${byte}.${bit}`;
      if (!mems.has(cand) && !addrs.has(cand)) return cand;
    }
  }
  return 'M1.0';
}

function nextFreeTimer(networks: Network[]): string {
  const { timers } = collectUsedOperands(networks);
  for (let i = 0; i <= 15; i++) {
    if (!timers.has(`T${i}`)) return `T${i}`;
  }
  return 'T0';
}

function nextFreeCounter(networks: Network[]): string {
  const { counters } = collectUsedOperands(networks);
  for (let i = 0; i <= 15; i++) {
    if (!counters.has(`C${i}`)) return `C${i}`;
  }
  return 'C0';
}

function nextFreeMBit(networks: Network[]): string {
  const { mems, addrs } = collectUsedOperands(networks);
  for (let byte = 0; byte <= 3; byte++) {
    for (let bit = 0; bit <= 7; bit++) {
      const cand = `M${byte}.${bit}`;
      if (!mems.has(cand) && !addrs.has(cand)) return cand;
    }
  }
  return 'M0.0';
}

function nextFreeBits(
  prefix: 'I' | 'Q',
  count: number,
  networks: Network[]
): string[] {
  const { addrs } = collectUsedOperands(networks);
  const result: string[] = [];
  for (let byte = 0; byte <= 3 && result.length < count; byte++) {
    for (let bit = 0; bit <= 7 && result.length < count; bit++) {
      const cand = `${prefix}${byte}.${bit}`;
      if (!addrs.has(cand)) result.push(cand);
    }
  }
  while (result.length < count) result.push(`${prefix}0.0`);
  return result;
}

function nextFreeBit(prefix: 'I' | 'Q', networks: Network[]): string {
  return nextFreeBits(prefix, 1, networks)[0];
}

export function createDefaultElement(
  type: ElementType,
  existingNetworks: Network[] = []
): ElementNode {
  const id = genId('el');

  if (type === 'NO' || type === 'NC') {
    return { id, kind: 'ELEMENT', type, address: nextFreeBit('I', existingNetworks) };
  }
  if (type === 'NOT') {
    return { id, kind: 'ELEMENT', type, address: '' };
  }
  if (type === 'MID') {
    return { id, kind: 'ELEMENT', type, address: nextFreeMBit(existingNetworks) };
  }
  if (type === 'SAVE') {
    return { id, kind: 'ELEMENT', type, address: 'BR' };
  }
  if (type === 'P' || type === 'N') {
    return { id, kind: 'ELEMENT', type, address: '', edgeBit: nextFreeEdgeBit(existingNetworks) };
  }
  if (type === 'POS_BOX' || type === 'NEG_BOX') {
    return { id, kind: 'ELEMENT', type, address: nextFreeBit('I', existingNetworks), edgeBit: nextFreeEdgeBit(existingNetworks) };
  }
  if (type === 'POS_COIL' || type === 'NEG_COIL') {
    return { id, kind: 'ELEMENT', type, address: nextFreeBit('Q', existingNetworks), edgeBit: nextFreeEdgeBit(existingNetworks) };
  }
  if (type === 'COIL' || type === 'NCOIL' || type === 'SET' || type === 'RESET') {
    return { id, kind: 'ELEMENT', type, address: nextFreeBit('Q', existingNetworks) };
  }
  if (type === 'SR') {
    return {
      id,
      kind: 'ELEMENT',
      type: 'SR',
      address: nextFreeMBit(existingNetworks),
      pinSRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[0] }],
      pinRRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[1] }],
    };
  }
  if (type === 'RS') {
    return {
      id,
      kind: 'ELEMENT',
      type: 'RS',
      address: nextFreeMBit(existingNetworks),
      pinRRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[1] }],
      pinSRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[0] }],
    };
  }
  if (S5_TIMER_BOX_TYPES.includes(type)) {
    return {
      id,
      kind: 'ELEMENT',
      type,
      address: nextFreeTimer(existingNetworks),
      tv: 'S5T#3S',
      presetMs: 3000,
      pinSRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[0] }],
      pinRRow: [],
    };
  }
  if (IEC_TIMER_TYPES.includes(type)) {
    return {
      id,
      kind: 'ELEMENT',
      type,
      address: nextFreeTimer(existingNetworks),
      tv: 'S5T#3S',
      presetMs: 3000,
      pinInRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[0] }],
      pinRRow: [],
    };
  }
  if (S5_TIMER_COIL_TYPES.includes(type)) {
    return {
      id,
      kind: 'ELEMENT',
      type,
      address: nextFreeTimer(existingNetworks),
      tv: 'S5T#3S',
      presetMs: 3000,
    };
  }
  if (type === 'S_CU') {
    return {
      id,
      kind: 'ELEMENT',
      type,
      address: nextFreeCounter(existingNetworks),
      presetValue: 5,
      pinInRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[0] }],
      pinSRow: [],
      pinRRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[1] }],
    };
  }
  if (type === 'S_CD') {
    return {
      id,
      kind: 'ELEMENT',
      type,
      address: nextFreeCounter(existingNetworks),
      presetValue: 5,
      pinCDRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[0] }],
      pinSRow: [],
      pinRRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[1] }],
    };
  }
  if (type === 'S_CUD') {
    return {
      id,
      kind: 'ELEMENT',
      type,
      address: nextFreeCounter(existingNetworks),
      presetValue: 5,
      pinInRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[0] }],
      pinCDRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[1] }],
      pinSRow: [],
      pinRRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[2] }],
    };
  }
  if (type === 'CTU') {
    return {
      id,
      kind: 'ELEMENT',
      type,
      address: nextFreeCounter(existingNetworks),
      presetValue: 5,
      pinInRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[0] }],
      pinRRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[1] }],
    };
  }
  if (type === 'CTD') {
    return {
      id,
      kind: 'ELEMENT',
      type,
      address: nextFreeCounter(existingNetworks),
      presetValue: 5,
      pinCDRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[0] }],
      pinRRow: [{ id: genId('el'), kind: 'ELEMENT', type: 'NO', address: nextFreeBits('I', 3, existingNetworks)[2] }],
    };
  }
  if (S5_COUNTER_COIL_TYPES.includes(type)) {
    return {
      id,
      kind: 'ELEMENT',
      type,
      address: nextFreeCounter(existingNetworks),
      presetValue: 5,
    };
  }
  if (COMPARE_TYPES.includes(type)) {
    return {
      id,
      kind: 'ELEMENT',
      type,
      address: '',
      in1: 'MW0',
      in2: '10',
    };
  }
  if (
    MATH_INT_TYPES.includes(type) ||
    MATH_REAL_TYPES.includes(type) ||
    WORD_LOGIC_TYPES.includes(type)
  ) {
    return {
      id,
      kind: 'ELEMENT',
      type,
      address: '',
      in1: 'MW0',
      in2: '1',
      out: 'MW2',
    };
  }
  if (type === 'MOVE' || CONVERT_TYPES.includes(type)) {
    return {
      id,
      kind: 'ELEMENT',
      type,
      address: '',
      in1: 'MW0',
      out: 'MW2',
    };
  }
  if (ANALOG_TYPES.includes(type)) {
    // Fixed base operands (no auto-increment addressing): the defaults chain
    // SCALE -> MW20 -> LIMIT/FILTER/AVG/TOTALIZER/HYSTERESIS/PID(PV) and
    // UNSCALE MW20 -> PQW0, so a freshly inserted set works together.
    const base: ElementNode = {
      id,
      kind: 'ELEMENT',
      type,
      address: '',
      analog: defaultAnalogParams(type),
    };
    switch (type) {
      case 'SCALE':
        return { ...base, address: 'M10.0', in1: 'PIW0', out: 'MW20' };
      case 'UNSCALE':
        return { ...base, address: 'M10.1', in1: 'MW20', out: 'PQW0' };
      case 'LIMIT':
        return { ...base, in1: 'MW20', out: 'MW22' };
      case 'FILTER':
        return { ...base, in1: 'MW20', out: 'MW24' };
      case 'RAMP':
        return { ...base, in1: 'MW24', out: 'MW26' };
      case 'HYSTERESIS':
        return { ...base, address: 'M10.2', in1: 'MW20' };
      case 'PID':
        return { ...base, in1: '50', in2: 'MW20', out: 'MW28' };
      case 'AVG':
        return { ...base, in1: 'MW20', out: 'MW30' };
      case 'TOTALIZER':
        return { ...base, in1: 'MW20', out: 'MW32' };
      default:
        return base;
    }
  }
  // JMP, JMPN, LBL
  return {
    id,
    kind: 'ELEMENT',
    type,
    address: 'LBL1',
  };
}

export function findElementInNodes(nodes: LadderNode[], targetId: string): ElementNode | null {
  for (const node of nodes) {
    if (node.kind === 'ELEMENT') {
      if (node.id === targetId) return node;
      for (const f of ALL_PIN_FIELDS) {
        const row = node[f];
        if (row) {
          const found = findElementInNodes(row, targetId);
          if (found) return found;
        }
      }
    } else {
      for (const leg of node.branches) {
        const found = findElementInNodes(leg, targetId);
        if (found) return found;
      }
    }
  }
  return null;
}

export function findElementById(
  networks: Network[],
  networkId: string,
  nodeId: string | null
): ElementNode | null {
  if (!nodeId) return null;
  const net = networks.find((n) => n.id === networkId);
  if (!net) return null;
  return findElementInNodes(net.nodes, nodeId);
}

export function findPinContext(
  networks: Network[],
  networkId: string,
  targetId: string | null
): { owner: ElementNode; pin: BoxPinKey } | null {
  if (!targetId) return null;
  const net = networks.find((n) => n.id === networkId);
  if (!net) return null;

  const search = (
    nodes: LadderNode[],
    currentContext: { owner: ElementNode; pin: BoxPinKey } | null
  ): { owner: ElementNode; pin: BoxPinKey } | null => {
    for (const node of nodes) {
      if (node.id === targetId) return currentContext;
      if (node.kind === 'ELEMENT') {
        const specs = getBoxPinSpecs(node.type);
        for (const spec of specs) {
          const row = node[spec.field];
          if (row) {
            const found = search(row, { owner: node, pin: spec.key });
            if (found) return found;
          }
        }
      } else {
        for (const leg of node.branches) {
          const found = search(leg, currentContext);
          if (found) return found;
        }
      }
    }
    return null;
  };

  return search(net.nodes, null);
}

/**
 * Normalizes nested branch structures while PRESERVING empty legs (`[]`)
 * inside branches with >= 2 legs so F8 empty branches survive editing,
 * localStorage persistence, and JSON export/import.
 */
function normalizeNodes(nodes: LadderNode[]): LadderNode[] {
  const result: LadderNode[] = [];
  for (const node of nodes) {
    if (node.kind === 'ELEMENT') {
      result.push(mapAllPinRowLists(node, normalizeNodes));
    } else {
      const cleanedLegs = node.branches.map((leg) => normalizeNodes(leg));
      if (cleanedLegs.length === 0) {
        continue;
      } else if (cleanedLegs.length === 1) {
        result.push(...cleanedLegs[0]);
      } else {
        result.push({ ...node, branches: cleanedLegs });
      }
    }
  }
  return result;
}

function mapPinRows(
  node: ElementNode,
  fn: (list: LadderNode[]) => { list: LadderNode[]; changed: boolean }
): { node: ElementNode; changed: boolean } {
  let changed = false;
  const patch: Partial<ElementNode> = {};
  for (const f of ALL_PIN_FIELDS) {
    const row = node[f];
    if (!changed && row !== undefined) {
      const res = fn(row);
      if (res.changed) {
        changed = true;
        patch[f] = res.list;
      }
    }
  }
  if (!changed) return { node, changed: false };
  return {
    node: { ...node, ...patch },
    changed: true,
  };
}

export function clearBoxPinRow(
  networks: Network[],
  networkId: string,
  ownerId: string,
  pinName: BoxPinKey
): Network[] {
  const owner = findElementById(networks, networkId, ownerId);
  if (!owner) return networks;
  const field = getBoxPinField(owner.type, pinName);
  return updateElementById(networks, networkId, ownerId, { [field]: [] });
}

/** Backwards-compatible alias */
export const clearFlipFlopPinRow = clearBoxPinRow;

export function insertNodeAtSelection(
  networks: Network[],
  selection: SelectionTarget,
  newNode: LadderNode,
  position: 'after' | 'before' = 'after'
): Network[] {
  const isNewMultiPinBox =
    newNode.kind === 'ELEMENT' && isMultiPinBoxType(newNode.type);

  // Helper: when inserting a fresh multi-pin box (SR/RS/timer/counter) onto a rung after existing
  // input contacts, absorb preceding contacts (back to previous coil or multi-pin box) into its primary pin row.
  const spliceWithBoxAbsorption = (
    nodes: LadderNode[],
    insertIdx: number
  ): LadderNode[] => {
    const copy = [...nodes];
    if (!isNewMultiPinBox || selection.pinOwnerId) {
      copy.splice(insertIdx, 0, newNode);
      return copy;
    }
    let startIdx = insertIdx;
    while (startIdx > 0) {
      const prev = copy[startIdx - 1];
      if (
        prev.kind === 'ELEMENT' &&
        (isCoilType(prev.type) || isMultiPinBoxType(prev.type))
      ) {
        break;
      }
      startIdx -= 1;
    }
    if (startIdx < insertIdx) {
      const absorbed = copy.slice(startIdx, insertIdx);
      const box = newNode as ElementNode;
      const primarySpec = getBoxPinSpecs(box.type).find((s) => s.isPrimary) ?? getBoxPinSpecs(box.type)[0];
      const upgraded: ElementNode = primarySpec
        ? { ...box, [primarySpec.field]: absorbed }
        : box;
      copy.splice(startIdx, insertIdx - startIdx, upgraded);
      return copy;
    }
    copy.splice(insertIdx, 0, newNode);
    return copy;
  };

  // Priority 1: Inserting into a specific empty branch leg (works on main rung AND inside any box pin row!)
  if (
    selection.branchId !== undefined &&
    selection.legIndex !== undefined &&
    !selection.nodeId
  ) {
    const insertIntoBranchLeg = (nodes: LadderNode[]): { list: LadderNode[]; inserted: boolean } => {
      let inserted = false;
      const mapped = nodes.map((n) => {
        if (inserted) return n;
        if (n.kind === 'BRANCH') {
          if (n.id === selection.branchId) {
            inserted = true;
            const nextBranches = n.branches.map((leg, idx) =>
              idx === selection.legIndex ? [...leg, newNode] : leg
            );
            return { ...n, branches: nextBranches };
          }
          const nextBranches = n.branches.map((leg) => {
            if (inserted) return leg;
            const res = insertIntoBranchLeg(leg);
            if (res.inserted) inserted = true;
            return res.list;
          });
          return { ...n, branches: nextBranches };
        }
        const sub = mapPinRows(n, (row) => {
          const r = insertIntoBranchLeg(row);
          return { list: r.list, changed: r.inserted };
        });
        if (sub.changed) inserted = true;
        return sub.node;
      });
      return { list: mapped, inserted };
    };

    return networks.map((net) => {
      if (net.id !== selection.networkId) return net;
      const res = insertIntoBranchLeg(net.nodes);
      return res.inserted ? { ...net, nodes: res.list } : net;
    });
  }

  // Priority 2: Direct insertion into a multi-pin box's pin row (when a pin tab is active)
  if (
    selection.pinOwnerId &&
    selection.pinName &&
    (!selection.nodeId || selection.nodeId === selection.pinOwnerId)
  ) {
    const insertIntoOwnerPin = (nodes: LadderNode[]): { list: LadderNode[]; inserted: boolean } => {
      let inserted = false;
      const mapped = nodes.map((n) => {
        if (inserted) return n;
        if (n.kind === 'ELEMENT') {
          if (n.id === selection.pinOwnerId) {
            inserted = true;
            const pinField = getBoxPinField(n.type, selection.pinName!);
            const currentRow = n[pinField] ?? [];
            return { ...n, [pinField]: [...currentRow, newNode] };
          }
          const sub = mapPinRows(n, (row) => {
            const r = insertIntoOwnerPin(row);
            return { list: r.list, changed: r.inserted };
          });
          if (sub.changed) inserted = true;
          return sub.node;
        }
        const nextBranches = n.branches.map((leg) => {
          if (inserted) return leg;
          const r = insertIntoOwnerPin(leg);
          if (r.inserted) inserted = true;
          return r.list;
        });
        return { ...n, branches: nextBranches };
      });
      return { list: mapped, inserted };
    };

    return networks.map((net) => {
      if (net.id !== selection.networkId) return net;
      const res = insertIntoOwnerPin(net.nodes);
      return res.inserted ? { ...net, nodes: res.list } : net;
    });
  }

  // Priority 3: Standard insertion after/before selected node (on main rung, inside branch, or inside pin row)
  const insertInList = (nodes: LadderNode[]): { list: LadderNode[]; inserted: boolean } => {
    if (!selection.nodeId) {
      return {
        list: spliceWithBoxAbsorption(nodes, nodes.length),
        inserted: true,
      };
    }

    const idx = nodes.findIndex((n) => n.id === selection.nodeId);
    if (idx !== -1) {
      const insertIdx = position === 'before' ? idx : idx + 1;
      return {
        list: spliceWithBoxAbsorption(nodes, insertIdx),
        inserted: true,
      };
    }

    let inserted = false;
    const mapped = nodes.map((n) => {
      if (inserted) return n;
      if (n.kind === 'BRANCH') {
        const nextBranches = n.branches.map((leg) => {
          if (inserted) return leg;
          const res = insertInList(leg);
          if (res.inserted) inserted = true;
          return res.list;
        });
        return { ...n, branches: nextBranches };
      }
      const sub = mapPinRows(n, (row) => {
        const r = insertInList(row);
        return { list: r.list, changed: r.inserted };
      });
      if (sub.changed) inserted = true;
      return sub.node;
    });

    return { list: mapped, inserted };
  };

  return networks.map((net) => {
    if (net.id !== selection.networkId) return net;
    const res = insertInList(net.nodes);
    const nextNodes = !res.inserted
      ? spliceWithBoxAbsorption(net.nodes, net.nodes.length)
      : res.list;
    return { ...net, nodes: syncBranchCloseMetadataInList(nextNodes, null) };
  });
}

export function deleteNodeById(
  networks: Network[],
  networkId: string,
  nodeId: string
): Network[] {
  const removeFromList = (nodes: LadderNode[]): { list: LadderNode[]; removed: boolean } => {
    const out: LadderNode[] = [];
    let removed = false;
    for (const node of nodes) {
      if (node.id === nodeId) {
        removed = true;
        continue;
      }
      if (node.kind === 'BRANCH') {
        const nextBranches: LadderNode[][] = [];
        for (const leg of node.branches) {
          const res = removeFromList(leg);
          if (res.removed) {
            removed = true;
            // Only drop the leg that became empty specifically because we deleted its last element
            if (res.list.length > 0) {
              nextBranches.push(res.list);
            }
          } else {
            nextBranches.push(res.list);
          }
        }
        if (nextBranches.length === 1) {
          out.push(...nextBranches[0]);
        } else if (nextBranches.length >= 2) {
          out.push({ ...node, branches: nextBranches });
        }
      } else if (hasAnyPinRow(node)) {
        const sub = mapPinRows(node, (row) => {
          const r = removeFromList(row);
          return { list: r.list, changed: r.removed };
        });
        if (sub.changed) removed = true;
        out.push(sub.node);
      } else {
        out.push(node);
      }
    }
    return { list: out, removed };
  };

  return networks.map((net) => {
    if (net.id !== networkId) return net;
    return {
      ...net,
      nodes: syncBranchCloseMetadataInList(normalizeNodes(removeFromList(net.nodes).list), null),
    };
  });
}

/**
 * Deletes a specific branch leg (e.g., an empty F8 branch slot) and collapses
 * the branch if only one leg remains.
 */
export function deleteBranchLeg(
  networks: Network[],
  networkId: string,
  branchId: string,
  legIndex: number
): Network[] {
  const removeLeg = (nodes: LadderNode[]): LadderNode[] => {
    const out: LadderNode[] = [];
    for (const node of nodes) {
      if (node.kind === 'BRANCH') {
        if (node.id === branchId) {
          const nextLegs = node.branches.filter((_, i) => i !== legIndex);
          if (nextLegs.length === 1) {
            out.push(...nextLegs[0]);
          } else if (nextLegs.length >= 2) {
            out.push({ ...node, branches: nextLegs });
          }
        } else {
          out.push({
            ...node,
            branches: node.branches.map((leg) => removeLeg(leg)),
          });
        }
      } else {
        out.push(mapAllPinRowLists(node, removeLeg));
      }
    }
    return out;
  };

  return networks.map((net) => {
    if (net.id !== networkId) return net;
    return {
      ...net,
      nodes: syncBranchCloseMetadataInList(normalizeNodes(removeLeg(net.nodes)), null),
    };
  });
}

/**
 * Deletes an entire parallel branch by ID, removing all parallel legs and any closing wire/join dot
 * while cleanly preserving the main rung path (`branches[0]`) if non-empty (or removing the branch
 * completely if `branches[0]` is empty). Leaves zero dangling wires or orphaned join dots.
 */
export function deleteBranchById(
  networks: Network[],
  networkId: string,
  branchId: string
): Network[] {
  const removeBranch = (nodes: LadderNode[]): LadderNode[] => {
    const out: LadderNode[] = [];
    for (const node of nodes) {
      if (node.kind === 'BRANCH') {
        if (node.id === branchId) {
          const mainLeg = node.branches[0] ?? [];
          if (mainLeg.length > 0) {
            out.push(...mainLeg);
          }
          continue;
        }
        out.push({
          ...node,
          branches: node.branches.map((leg) => removeBranch(leg)),
        });
      } else {
        out.push(mapAllPinRowLists(node, removeBranch));
      }
    }
    return out;
  };

  return networks.map((net) => {
    if (net.id !== networkId) return net;
    return {
      ...net,
      nodes: syncBranchCloseMetadataInList(normalizeNodes(removeBranch(net.nodes)), null),
    };
  });
}

/**
 * Deletes a whole network by ID (preserving at least 1 network) and cleanly renumbers
 * any default-titled networks ("Network N") in order NW1, NW2, NW3...
 */
export function deleteNetworkById(
  networks: Network[],
  networkId: string
): Network[] {
  if (networks.length <= 1) return networks;
  const remaining = networks.filter((n) => n.id !== networkId);
  if (remaining.length === networks.length) return networks;
  return remaining.map((net, idx) => ({
    ...net,
    title: /^Network \d+$/.test(net.title.trim()) ? `Network ${idx + 1}` : net.title,
  }));
}

export function updateElementById(
  networks: Network[],
  networkId: string,
  nodeId: string,
  patch: Partial<ElementNode>
): Network[] {
  const updateList = (nodes: LadderNode[]): LadderNode[] =>
    nodes.map((node) => {
      if (node.kind === 'ELEMENT') {
        if (node.id === nodeId) {
          return { ...node, ...patch };
        }
        return mapAllPinRowLists(node, updateList);
      }
      return {
        ...node,
        branches: node.branches.map((leg) => updateList(leg)),
      };
    });

  return networks.map((net) => {
    if (net.id !== networkId) return net;
    return { ...net, nodes: syncBranchCloseMetadataInList(updateList(net.nodes), null) };
  });
}

/**
 * Opens an EMPTY, UNCLOSED parallel OR branch (F8) everywhere: main rungs, nested branches,
 * and inside any multi-pin box's pin row (SR/RS, timers, counters).
 * - Never pre-fills default contacts.
 * - Never auto-closes at the end of the rung or box pin — starts open (`closed: false`) so the
 *   user explicitly chooses the closing point via the "Close branch / Connect to…" control.
 */
export function openBranchF8(
  networks: Network[],
  selection: SelectionTarget
): { networks: Network[]; emptyBranchTarget: EmptyBranchTarget | null } {
  const targetNet = networks.find((n) => n.id === selection.networkId);
  if (!targetNet) return { networks, emptyBranchTarget: null };

  // Case 0: Already selecting an empty branch leg -> add another empty parallel leg to that branch
  if (
    selection.branchId !== undefined &&
    selection.legIndex !== undefined &&
    !selection.nodeId
  ) {
    return addParallelLegToBranch(networks, selection.networkId, selection.branchId);
  }

  // Helper to open a new UNCLOSED parallel branch inside a pin row list.
  // Wraps only the first element (leaving subsequent elements outside so the user can choose
  // mid-row closure OR end-of-pin-row closure instead of auto-closing at the box pin).
  const openEmptyBranchInRow = (
    row: LadderNode[]
  ): { nextRow: LadderNode[]; target: EmptyBranchTarget } => {
    if (row.length === 0) {
      const brId = genId('br');
      return {
        nextRow: [
          {
            id: brId,
            kind: 'BRANCH',
            branches: [[], []],
            closed: false,
            closeMode: 'open',
            closeLabel: 'unclosed',
          },
        ],
        target: { branchId: brId, legIndex: 0 },
      };
    }
    if (row.length === 1 && row[0].kind === 'BRANCH') {
      const br = row[0];
      const legIndex = br.branches.length;
      return {
        nextRow: [{ ...br, branches: [...br.branches, []] }],
        target: { branchId: br.id, legIndex },
      };
    }
    const brId = genId('br');
    const [first, ...rest] = row;
    return {
      nextRow: [
        {
          id: brId,
          kind: 'BRANCH',
          branches: [[first], []],
          closed: false,
          closeMode: 'open',
          closeLabel: 'unclosed',
        },
        ...rest,
      ],
      target: { branchId: brId, legIndex: 1 },
    };
  };

  // Case A: A multi-pin box pin tab is active (targeting the pin row directly)
  if (
    selection.pinOwnerId &&
    selection.pinName &&
    (!selection.nodeId || selection.nodeId === selection.pinOwnerId)
  ) {
    let target: EmptyBranchTarget | null = null;
    const applyToOwner = (nodes: LadderNode[]): LadderNode[] =>
      nodes.map((n) => {
        if (n.kind === 'ELEMENT') {
          if (n.id === selection.pinOwnerId) {
            const pinField = getBoxPinField(n.type, selection.pinName!);
            const res = openEmptyBranchInRow(n[pinField] ?? []);
            target = res.target;
            return { ...n, [pinField]: res.nextRow };
          }
          return mapAllPinRowLists(n, applyToOwner);
        }
        return { ...n, branches: n.branches.map((leg) => applyToOwner(leg)) };
      });

    const nextNetworks = networks.map((net) =>
      net.id === selection.networkId ? { ...net, nodes: applyToOwner(net.nodes) } : net
    );
    return { networks: nextNetworks, emptyBranchTarget: target };
  }

  // Case B: Whole network selected (no nodeId)
  if (!selection.nodeId) {
    if (targetNet.nodes.length === 0) {
      const brId = genId('br');
      const branch: BranchNode = {
        id: brId,
        kind: 'BRANCH',
        branches: [[], []],
        closed: false,
        closeMode: 'open',
        closeLabel: 'unclosed',
      };
      return {
        networks: networks.map((n) =>
          n.id === selection.networkId ? { ...n, nodes: [branch] } : n
        ),
        emptyBranchTarget: { branchId: brId, legIndex: 0 },
      };
    }
    const first = targetNet.nodes[0];
    if (first.kind === 'BRANCH') {
      const legIndex = first.branches.length;
      const updatedBranch: BranchNode = {
        ...first,
        branches: [...first.branches, []],
      };
      return {
        networks: networks.map((n) =>
          n.id === selection.networkId
            ? { ...n, nodes: [updatedBranch, ...n.nodes.slice(1)] }
            : n
        ),
        emptyBranchTarget: { branchId: first.id, legIndex },
      };
    }
    const brId = genId('br');
    const branch: BranchNode = {
      id: brId,
      kind: 'BRANCH',
      branches: [[first], []],
      closed: false,
      closeMode: 'open',
      closeLabel: 'unclosed',
    };
    return {
      networks: networks.map((n) =>
        n.id === selection.networkId
          ? { ...n, nodes: [branch, ...n.nodes.slice(1)] }
          : n
      ),
      emptyBranchTarget: { branchId: brId, legIndex: 1 },
    };
  }

  // Case C: Specific element selected (on main rung, inside nested branches, OR inside any pin row)
  let target: EmptyBranchTarget | null = null;
  const wrapInList = (nodes: LadderNode[]): LadderNode[] => {
    const out: LadderNode[] = [];
    for (const node of nodes) {
      if (node.id === selection.nodeId) {
        if (node.kind === 'BRANCH') {
          const legIndex = node.branches.length;
          target = { branchId: node.id, legIndex };
          out.push({
            ...node,
            branches: [...node.branches, []],
          });
        } else {
          const brId = genId('br');
          target = { branchId: brId, legIndex: 1 };
          const branch: BranchNode = {
            id: brId,
            kind: 'BRANCH',
            branches: [[node], []],
            closed: false,
            closeMode: 'open',
            closeLabel: 'unclosed',
          };
          out.push(branch);
        }
      } else if (node.kind === 'BRANCH') {
        out.push({
          ...node,
          branches: node.branches.map((leg) => wrapInList(leg)),
        });
      } else {
        out.push(mapAllPinRowLists(node, wrapInList));
      }
    }
    return out;
  };

  const nextNetworks = networks.map((net) => {
    if (net.id !== selection.networkId) return net;
    return { ...net, nodes: wrapInList(net.nodes) };
  });

  return { networks: nextNetworks, emptyBranchTarget: target };
}

export function addParallelLegToBranch(
  networks: Network[],
  networkId: string,
  branchId: string
): { networks: Network[]; emptyBranchTarget: EmptyBranchTarget | null } {
  let target: EmptyBranchTarget | null = null;

  const addInList = (nodes: LadderNode[]): LadderNode[] =>
    nodes.map((node) => {
      if (node.kind === 'BRANCH') {
        if (node.id === branchId) {
          const legIndex = node.branches.length;
          target = { branchId: node.id, legIndex };
          return {
            ...node,
            branches: [...node.branches, []],
          };
        }
        return {
          ...node,
          branches: node.branches.map((leg) => addInList(leg)),
        };
      }
      return mapAllPinRowLists(node, addInList);
    });

  return {
    networks: networks.map((net) =>
      net.id === networkId ? { ...net, nodes: addInList(net.nodes) } : net
    ),
    emptyBranchTarget: target,
  };
}

export function extendBranchF9(
  networks: Network[],
  selection: SelectionTarget
): { networks: Network[]; extended: boolean } {
  if (!selection.nodeId) return { networks, extended: false };

  let extended = false;

  const containsNode = (nodes: LadderNode[], targetId: string): boolean => {
    for (const n of nodes) {
      if (n.id === targetId) return true;
      if (n.kind === 'BRANCH' && n.branches.some((leg) => containsNode(leg, targetId))) {
        return true;
      }
      if (n.kind === 'ELEMENT') {
        for (const f of ALL_PIN_FIELDS) {
          const row = n[f];
          if (row && containsNode(row, targetId)) return true;
        }
      }
    }
    return false;
  };

  const extendInList = (nodes: LadderNode[]): LadderNode[] => {
    const recursed = nodes.map((n) => {
      if (n.kind === 'BRANCH') {
        return {
          ...n,
          branches: n.branches.map((leg) => extendInList(leg)),
        };
      }
      return mapAllPinRowLists(n, extendInList);
    });
    if (extended) return recursed;

    for (let i = 0; i < recursed.length; i++) {
      const node = recursed[i];
      if (
        node.kind === 'BRANCH' &&
        containsNode([node], selection.nodeId!) &&
        i + 1 < recursed.length
      ) {
        const nextSibling = recursed[i + 1];
        if (nextSibling.kind === 'ELEMENT' && isCoilType(nextSibling.type)) {
          continue;
        }
        const nextBranches = node.branches.map((leg, idx) =>
          idx === 0 ? [...leg, nextSibling] : leg
        );
        const updatedBranch: BranchNode = {
          ...node,
          branches: nextBranches,
          closed: true,
        };
        const copy = [...recursed];
        copy.splice(i, 2, updatedBranch);
        extended = true;
        return copy;
      }
    }

    return recursed;
  };

  const nextNetworks = networks.map((net) => {
    if (net.id !== selection.networkId) return net;
    return { ...net, nodes: syncBranchCloseMetadataInList(extendInList(net.nodes), null) };
  });

  return { networks: nextNetworks, extended };
}

/** True only when F9 can move the selected branch's closing point one element right. */
export function canExtendBranchF9(
  networks: Network[],
  selection: SelectionTarget
): boolean {
  return extendBranchF9(networks, selection).extended;
}

/* ============================================================================
 * Per-Branch Closing Point Calculation, Selection & Persistence
 * ==========================================================================*/

function describeNodeShort(node: LadderNode): string {
  if (node.kind === 'BRANCH') return 'OR branch';
  if (node.type === 'NOT') return 'NOT';
  if (node.type === 'P' || node.type === 'N') {
    return `${node.type}(${node.edgeBit || 'M1.0'})`;
  }
  if (node.address && node.address.trim()) {
    return node.address.trim();
  }
  return node.type;
}

function buildBranchClosingOptions(
  br: BranchNode,
  tailItems: LadderNode[],
  pinContext: { owner: ElementNode; pin: BoxPinKey } | null
): BranchClosingOption[] {
  const headItems = br.branches[0] ?? [];
  const combined = [...headItems, ...tailItems];
  const isClosed = br.closed !== false;
  const currentSplit = isClosed ? headItems.length : -1;
  const pinLabel = pinContext ? getBoxPinLabel(pinContext.owner.type, pinContext.pin) : null;
  const pinOwnerAddr = pinContext
    ? pinContext.owner.address || pinContext.owner.type
    : null;

  const options: BranchClosingOption[] = [];

  if (combined.length === 0) {
    if (pinLabel) {
      options.push({
        id: 'split_0',
        splitCount: 0,
        closeMode: 'pin',
        label: `At ${pinLabel} pin (${pinOwnerAddr})`,
        shortLabel: `at ${pinLabel} pin`,
        detail: `Connects directly into ${pinLabel} pin`,
        isCurrent: currentSplit === 0,
      });
    } else {
      options.push({
        id: 'split_0',
        splitCount: 0,
        closeMode: 'end',
        label: 'End of rung',
        shortLabel: 'end of rung',
        detail: 'Closes branch at the end of the rung',
        isCurrent: currentSplit === 0,
      });
    }
    return options;
  }

  for (let k = 1; k <= combined.length; k++) {
    const prevNode = combined[k - 1];
    const nextNode = combined[k];
    const prevShort = describeNodeShort(prevNode);

    if (nextNode && nextNode.kind === 'ELEMENT' && isCoilType(nextNode.type)) {
      const nextAddr = nextNode.address || nextNode.type;
      options.push({
        id: `split_${k}`,
        splitCount: k,
        closeMode: 'before_output',
        closeTargetId: nextNode.id,
        label: `After ${prevShort} · At ${nextAddr}`,
        shortLabel: `at ${nextAddr}`,
        detail: `End of logic · connects into ${nextNode.type} ${nextAddr}`,
        isCurrent: currentSplit === k,
      });
    } else if (nextNode && nextNode.kind === 'ELEMENT' && isMultiPinBoxType(nextNode.type)) {
      const primarySpec =
        getBoxPinSpecs(nextNode.type).find((s) => s.isPrimary) ??
        getBoxPinSpecs(nextNode.type)[0];
      const targetPin = primarySpec ? primarySpec.label : 'IN';
      const nextAddr = nextNode.address || nextNode.type;
      options.push({
        id: `split_${k}`,
        splitCount: k,
        closeMode: 'before_output',
        closeTargetId: nextNode.id,
        label: `After ${prevShort} · At ${targetPin} pin (${nextAddr})`,
        shortLabel: `at ${targetPin} pin`,
        detail: `Connects into ${nextNode.type} ${nextAddr} ${targetPin} pin`,
        isCurrent: currentSplit === k,
      });
    } else if (nextNode) {
      const nextShort = describeNodeShort(nextNode);
      options.push({
        id: `split_${k}`,
        splitCount: k,
        closeMode: 'after_node',
        closeTargetId: prevNode.id,
        label: `After ${prevShort}`,
        shortLabel: `after ${prevShort}`,
        detail: `${pinLabel ? 'Mid-row' : 'Mid-rung'} · joins before ${nextShort}`,
        isCurrent: currentSplit === k,
      });
    } else if (pinLabel) {
      options.push({
        id: `split_${k}`,
        splitCount: k,
        closeMode: 'pin',
        closeTargetId: prevNode.id,
        label: `At ${pinLabel} pin (after ${prevShort})`,
        shortLabel: `at ${pinLabel} pin`,
        detail: `End of ${pinLabel} pin row (${pinOwnerAddr})`,
        isCurrent: currentSplit === k,
      });
    } else if (prevNode.kind === 'ELEMENT' && isCoilType(prevNode.type)) {
      options.push({
        id: `split_${k}`,
        splitCount: k,
        closeMode: 'end',
        closeTargetId: prevNode.id,
        label: `End of rung (parallel to ${prevShort})`,
        shortLabel: 'end of rung',
        detail: `Joins at right rail after ${prevShort} (parallel outputs)`,
        isCurrent: currentSplit === k,
      });
    } else {
      options.push({
        id: `split_${k}`,
        splitCount: k,
        closeMode: 'end',
        closeTargetId: prevNode.id,
        label: `After ${prevShort} · End of rung`,
        shortLabel: 'end of rung',
        detail: 'Closes at the end of the rung',
        isCurrent: currentSplit === k,
      });
    }
  }

  return options;
}

function syncBranchCloseMetadataInList(
  nodes: LadderNode[],
  pinContext: { owner: ElementNode; pin: BoxPinKey } | null
): LadderNode[] {
  return nodes.map((node, idx) => {
    if (node.kind === 'ELEMENT') {
      const specs = getBoxPinSpecs(node.type);
      if (specs.length === 0) return node;
      let changed = false;
      const patch: Partial<ElementNode> = {};
      for (const spec of specs) {
        const row = node[spec.field];
        if (row !== undefined) {
          const synced = syncBranchCloseMetadataInList(row, { owner: node, pin: spec.key });
          patch[spec.field] = synced;
          changed = true;
        }
      }
      return changed ? { ...node, ...patch } : node;
    }

    const syncedLegs = node.branches.map((leg) => syncBranchCloseMetadataInList(leg, pinContext));
    const updatedBr: BranchNode = { ...node, branches: syncedLegs };
    if (updatedBr.closed === false) {
      return {
        ...updatedBr,
        closed: false,
        closeMode: 'open',
        closeTargetId: undefined,
        closeLabel: 'unclosed',
      };
    }

    const tailItems = nodes.slice(idx + 1);
    const options = buildBranchClosingOptions(updatedBr, tailItems, pinContext);
    const currentOpt =
      options.find((o) => o.splitCount === (updatedBr.branches[0]?.length ?? 0)) ??
      options[options.length - 1];
    return {
      ...updatedBr,
      closed: true,
      closeMode: currentOpt ? currentOpt.closeMode : ('end' as BranchCloseMode),
      closeTargetId: currentOpt?.closeTargetId,
      closeLabel: currentOpt ? currentOpt.shortLabel : 'end of rung',
    };
  });
}

export interface BranchClosingInfo {
  branch: BranchNode;
  options: BranchClosingOption[];
  isClosed: boolean;
  currentLabel: string;
  pinContext: { owner: ElementNode; pin: BoxPinKey } | null;
}

export function findBranchById(
  networks: Network[],
  networkId: string,
  branchId: string | null | undefined
): BranchNode | null {
  if (!branchId) return null;
  const net = networks.find((n) => n.id === networkId);
  if (!net) return null;

  const search = (nodes: LadderNode[]): BranchNode | null => {
    for (const n of nodes) {
      if (n.kind === 'BRANCH') {
        if (n.id === branchId) return n;
        for (const leg of n.branches) {
          const found = search(leg);
          if (found) return found;
        }
      } else {
        for (const f of ALL_PIN_FIELDS) {
          const row = n[f];
          if (row) {
            const found = search(row);
            if (found) return found;
          }
        }
      }
    }
    return null;
  };

  return search(net.nodes);
}

export function getBranchClosingOptions(
  networks: Network[],
  networkId: string,
  branchId: string | null | undefined
): BranchClosingInfo | null {
  if (!branchId) return null;
  const net = networks.find((n) => n.id === networkId);
  if (!net) return null;

  const search = (
    nodes: LadderNode[],
    pinContext: { owner: ElementNode; pin: BoxPinKey } | null
  ): BranchClosingInfo | null => {
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (node.kind === 'BRANCH') {
        if (node.id === branchId) {
          const tailItems = nodes.slice(i + 1);
          const options = buildBranchClosingOptions(node, tailItems, pinContext);
          const isClosed = node.closed !== false;
          const currentOpt = options.find((o) => o.isCurrent);
          return {
            branch: node,
            options,
            isClosed,
            currentLabel: isClosed
              ? currentOpt?.shortLabel ?? node.closeLabel ?? 'end of rung'
              : 'unclosed',
            pinContext,
          };
        }
        for (const leg of node.branches) {
          const found = search(leg, pinContext);
          if (found) return found;
        }
      } else {
        const specs = getBoxPinSpecs(node.type);
        for (const spec of specs) {
          const row = node[spec.field];
          if (row) {
            const found = search(row, { owner: node, pin: spec.key });
            if (found) return found;
          }
        }
      }
    }
    return null;
  };

  return search(net.nodes, null);
}

/**
 * Closes a parallel branch (or moves an already-closed branch's closing point) to the exact
 * split index chosen by the user. Works in both directions (extending right or shrinking left)
 * on main rungs, nested branches, and all multi-pin box pin rows.
 */
export function setBranchCloseTarget(
  networks: Network[],
  networkId: string,
  branchId: string,
  splitCount: number
): Network[] {
  const applyInList = (
    nodes: LadderNode[],
    pinContext: { owner: ElementNode; pin: BoxPinKey } | null
  ): { list: LadderNode[]; changed: boolean } => {
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (node.kind === 'BRANCH' && node.id === branchId) {
        const headItems = node.branches[0] ?? [];
        const tailItems = nodes.slice(i + 1);
        const combined = [...headItems, ...tailItems];
        const clamped = Math.max(0, Math.min(splitCount, combined.length));
        const nextHead = combined.slice(0, clamped);
        const nextTail = combined.slice(clamped);

        const nextBranches = node.branches.map((leg, idx) =>
          idx === 0 ? nextHead : leg
        );
        const draftBranch: BranchNode = {
          ...node,
          branches: nextBranches,
          closed: true,
        };
        const options = buildBranchClosingOptions(draftBranch, nextTail, pinContext);
        const chosenOpt = options.find((o) => o.splitCount === clamped);
        const updatedBranch: BranchNode = {
          ...draftBranch,
          closeMode: chosenOpt ? chosenOpt.closeMode : 'end',
          closeTargetId: chosenOpt?.closeTargetId,
          closeLabel: chosenOpt ? chosenOpt.shortLabel : 'end of rung',
        };

        const before = nodes.slice(0, i);
        return {
          list: [...before, updatedBranch, ...nextTail],
          changed: true,
        };
      }
    }

    let changed = false;
    const mapped = nodes.map((node) => {
      if (changed) return node;
      if (node.kind === 'BRANCH') {
        const nextBranches = node.branches.map((leg) => {
          if (changed) return leg;
          const res = applyInList(leg, pinContext);
          if (res.changed) changed = true;
          return res.list;
        });
        return { ...node, branches: nextBranches };
      }
      const specs = getBoxPinSpecs(node.type);
      if (specs.length === 0) return node;
      const patch: Partial<ElementNode> = {};
      for (const spec of specs) {
        const row = node[spec.field];
        if (!changed && row !== undefined) {
          const res = applyInList(row, { owner: node, pin: spec.key });
          if (res.changed) {
            changed = true;
            patch[spec.field] = res.list;
          }
        }
      }
      return changed ? { ...node, ...patch } : node;
    });

    return { list: mapped, changed };
  };

  return networks.map((net) => {
    if (net.id !== networkId) return net;
    const res = applyInList(net.nodes, null);
    return res.changed
      ? { ...net, nodes: syncBranchCloseMetadataInList(res.list, null) }
      : net;
  });
}

/**
 * Disconnects (uncloses) a parallel branch so it remains open until the user chooses
 * a new closing point.
 */
export function uncloseBranch(
  networks: Network[],
  networkId: string,
  branchId: string
): Network[] {
  const updateInList = (nodes: LadderNode[]): LadderNode[] =>
    nodes.map((node) => {
      if (node.kind === 'BRANCH') {
        if (node.id === branchId) {
          return {
            ...node,
            closed: false,
            closeMode: 'open',
            closeTargetId: undefined,
            closeLabel: 'unclosed',
          };
        }
        return { ...node, branches: node.branches.map((leg) => updateInList(leg)) };
      }
      return mapAllPinRowLists(node, updateInList);
    });

  return networks.map((net) =>
    net.id === networkId ? { ...net, nodes: updateInList(net.nodes) } : net
  );
}

export function moveNodeInSeries(
  networks: Network[],
  networkId: string,
  nodeId: string,
  direction: 'left' | 'right'
): Network[] {
  const moveInList = (nodes: LadderNode[]): LadderNode[] => {
    const idx = nodes.findIndex((n) => n.id === nodeId);
    if (idx !== -1) {
      const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= nodes.length) return nodes;
      const copy = [...nodes];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item);
      return copy;
    }
    return nodes.map((n) => {
      if (n.kind === 'BRANCH') {
        return { ...n, branches: n.branches.map((leg) => moveInList(leg)) };
      }
      return mapAllPinRowLists(n, moveInList);
    });
  };

  return networks.map((net) => {
    if (net.id !== networkId) return net;
    return { ...net, nodes: moveInList(net.nodes) };
  });
}

export function findParentBranchId(
  networks: Network[],
  networkId: string,
  nodeId: string | null
): string | null {
  if (!nodeId) return null;
  const net = networks.find((n) => n.id === networkId);
  if (!net) return null;

  const search = (nodes: LadderNode[], parentBranchId: string | null): string | null => {
    for (const node of nodes) {
      if (node.id === nodeId) return parentBranchId;
      if (node.kind === 'BRANCH') {
        for (const leg of node.branches) {
          const found = search(leg, node.id);
          if (found !== null) return found;
        }
      } else if (node.kind === 'ELEMENT') {
        for (const f of ALL_PIN_FIELDS) {
          const row = node[f];
          if (row) {
            const found = search(row, null);
            if (found !== null) return found;
          }
        }
      }
    }
    return null;
  };

  return search(net.nodes, null);
}

function pinConfigToRow(pin?: Pin2Config): LadderNode[] {
  if (!pin || !pin.address || !pin.address.trim()) return [];
  return [
    {
      id: genId('el'),
      kind: 'ELEMENT',
      type: pin.contactType === 'NC' ? 'NC' : 'NO',
      address: normalizeAddress(pin.address),
    },
  ];
}

/**
 * Migrates legacy multi-pin boxes (SR/RS, S5 & IEC timers, S5 & IEC counters)
 * where preceding rung elements drove the primary pin and pin2/pinS/pinCD held
 * single fixed addresses into full editable pin rows.
 * Existing programs behave identically after migration.
 */
export function migrateNetworks(networks: Network[]): Network[] {
  const migrateNodeList = (nodes: LadderNode[]): LadderNode[] => {
    const out: LadderNode[] = [];
    let pendingPrefix: LadderNode[] = [];

    for (const node of nodes) {
      if (node.kind === 'BRANCH') {
        pendingPrefix.push({
          ...node,
          branches: node.branches.map((leg) => migrateNodeList(leg)),
        });
        continue;
      }

      if (isMultiPinBoxType(node.type)) {
        const specs = getBoxPinSpecs(node.type);
        const alreadyHasPinRows = specs.some((s) => node[s.field] !== undefined);

        if (alreadyHasPinRows) {
          if (pendingPrefix.length > 0) {
            out.push(...pendingPrefix);
            pendingPrefix = [];
          }
          const upgraded: ElementNode = { ...node };
          for (const s of specs) {
            upgraded[s.field] = migrateNodeList(upgraded[s.field] ?? []);
          }
          out.push(upgraded);
        } else {
          const migrated: ElementNode = { ...node };
          const primarySpec = specs.find((s) => s.isPrimary) ?? specs[0];

          // Initialize all expected pin rows to empty first
          for (const s of specs) {
            migrated[s.field] = [];
          }

          // Preceding contacts on the rung become the primary pin row
          if (primarySpec) {
            migrated[primarySpec.field] = pendingPrefix.length > 0 ? [...pendingPrefix] : [];
          }

          // Migrate legacy single-address pins into 1-contact pin rows
          if (node.type === 'RS') {
            migrated.pinSRow = pinConfigToRow(node.pin2);
          } else {
            const hasRPin = specs.some((s) => s.field === 'pinRRow');
            if (hasRPin) {
              migrated.pinRRow = pinConfigToRow(node.pin2);
            }
          }

          if (S5_COUNTER_BOX_TYPES.includes(node.type)) {
            migrated.pinSRow = pinConfigToRow(node.pinS);
            if (node.type === 'S_CUD') {
              migrated.pinCDRow = pinConfigToRow(node.pinCD);
            }
          }

          delete migrated.pin2;
          delete migrated.pinS;
          delete migrated.pinCD;

          pendingPrefix = [];
          out.push(migrated);
        }
        continue;
      }

      if (isCoilType(node.type)) {
        if (pendingPrefix.length > 0) {
          out.push(...pendingPrefix);
          pendingPrefix = [];
        }
        out.push(node);
        continue;
      }

      pendingPrefix.push(node);
    }

    if (pendingPrefix.length > 0) {
      out.push(...pendingPrefix);
    }

    return out;
  };

  return networks.map((net) => ({
    ...net,
    nodes: syncBranchCloseMetadataInList(migrateNodeList(net.nodes), null),
  }));
}

/**
 * Supports importing both our native simatic-lad-project.json format (`nodes`,
 * including full editable pin rows, empty F8 branches, or legacy pin2/pinS/pinCD)
 * AND legacy v11 plc-program.json format (`branches` + `outputs` + `branchTargets` + `pinInputs`).
 */
export function normalizeImportedProject(raw: unknown): ProjectSnapshot {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid JSON object');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.networks) || obj.networks.length === 0) {
    throw new Error('Missing networks array');
  }

  const first = obj.networks[0] as Record<string, unknown>;
  if (Array.isArray(first.nodes)) {
    const rawCustom = Array.isArray(obj.customIO) ? obj.customIO : [];
    const customSet = new Set<string>();
    for (const item of rawCustom) {
      const parsed = parseBitAddress(String(item || ''));
      if (parsed) customSet.add(parsed.canonical);
    }
    return {
      networks: migrateNetworks(obj.networks as Network[]),
      symbols: (obj.symbols as Record<string, string>) || {},
      words:
        (obj.words as Record<string, number>) ||
        (obj.MW as Record<string, number>) ||
        undefined,
      customIO: customSet.size > 0 ? Array.from(customSet) : undefined,
    };
  }

  // Legacy v11 format conversion: { branches: El[][], outputs: El[], branchTargets?: string[] }
  const convertLegacyEl = (le: Record<string, unknown>): ElementNode => {
    const type = String(le.type || 'NO') as ElementType;
    const node: ElementNode = {
      id: genId('el'),
      kind: 'ELEMENT',
      type,
      address: String(le.addr || ''),
    };
    if (le.mem) node.edgeBit = String(le.mem);
    if (le.rAddr) node.pin2 = { contactType: 'NO', address: String(le.rAddr) };
    if (type === 'RS' && le.sAddr) node.pin2 = { contactType: 'NO', address: String(le.sAddr) };
    if (type !== 'RS' && le.sAddr) node.pinS = { contactType: 'NO', address: String(le.sAddr) };
    if (le.cdAddr) node.pinCD = { contactType: 'NO', address: String(le.cdAddr) };
    if (le.tv) {
      node.tv = String(le.tv);
      node.presetMs = parseS5T(String(le.tv));
    }
    if (le.pv !== undefined) node.presetValue = parseInt(String(le.pv), 10) || 0;
    if (le.in1 !== undefined) node.in1 = String(le.in1);
    if (le.in2 !== undefined) node.in2 = String(le.in2);
    if (le.out !== undefined) node.out = String(le.out);
    if (le.analog && typeof le.analog === 'object') {
      node.analog = le.analog as AnalogParams;
    }
    return node;
  };

  const branchesToNodes = (brs: Record<string, unknown>[][]): LadderNode[] => {
    const nonEmpty = brs.filter((b) => b.length > 0);
    if (nonEmpty.length === 0) return [];
    if (nonEmpty.length === 1) return nonEmpty[0].map(convertLegacyEl);
    return [
      {
        id: genId('br'),
        kind: 'BRANCH',
        branches: nonEmpty.map((b) => b.map(convertLegacyEl)),
      },
    ];
  };

  const networks: Network[] = (obj.networks as Record<string, unknown>[]).map((ln, idx) => {
    const branches = Array.isArray(ln.branches)
      ? (ln.branches as Record<string, unknown>[][])
      : [[]];
    const outputs = Array.isArray(ln.outputs) ? (ln.outputs as Record<string, unknown>[]) : [];
    const branchTargets = Array.isArray(ln.branchTargets)
      ? (ln.branchTargets as string[])
      : null;

    // Special case: v11 multi-pin box mode with branchTargets or pinInputs
    if (
      outputs.length === 1 &&
      isMultiPinBoxType(String(outputs[0].type || '') as ElementType)
    ) {
      const rawOut = outputs[0];
      const box = convertLegacyEl(rawOut);
      const pinInputs =
        rawOut.pinInputs && typeof rawOut.pinInputs === 'object'
          ? (rawOut.pinInputs as Record<string, Record<string, unknown>[]>)
          : null;

      if (box.type === 'SR' || box.type === 'RS') {
        let pinSRow: LadderNode[] = [];
        let pinRRow: LadderNode[] = [];

        if (branchTargets && branchTargets.length === branches.length) {
          const sBrs = branches.filter((_, i) => branchTargets[i] === 'S');
          const rBrs = branches.filter((_, i) => branchTargets[i] === 'R');
          pinSRow = branchesToNodes(sBrs);
          pinRRow = branchesToNodes(rBrs);
        } else if (box.type === 'SR') {
          pinSRow = branchesToNodes(branches);
        } else {
          pinRRow = branchesToNodes(branches);
        }

        if (pinRRow.length === 0 && pinInputs?.R?.length) {
          pinRRow = pinInputs.R.map(convertLegacyEl);
        } else if (pinRRow.length === 0 && rawOut.rAddr) {
          pinRRow = [
            { id: genId('el'), kind: 'ELEMENT', type: 'NO', address: String(rawOut.rAddr) },
          ];
        }

        if (pinSRow.length === 0 && pinInputs?.S?.length) {
          pinSRow = pinInputs.S.map(convertLegacyEl);
        } else if (pinSRow.length === 0 && rawOut.sAddr) {
          pinSRow = [
            { id: genId('el'), kind: 'ELEMENT', type: 'NO', address: String(rawOut.sAddr) },
          ];
        }

        delete box.pin2;
        box.pinSRow = pinSRow;
        box.pinRRow = pinRRow;

        return {
          id: genId('net'),
          title: typeof ln.title === 'string' ? ln.title : `Network ${idx + 1}`,
          comment: '',
          nodes: [box],
        };
      }

      // Legacy v11 timer/counter boxes with optional pinInputs (e.g. R, S, CD)
      const specs = getBoxPinSpecs(box.type);
      const primarySpec = specs.find((s) => s.isPrimary) ?? specs[0];
      for (const s of specs) {
        box[s.field] = [];
      }
      if (primarySpec) {
        box[primarySpec.field] = branchesToNodes(branches);
      }
      if (pinInputs?.R?.length) {
        box.pinRRow = pinInputs.R.map(convertLegacyEl);
      } else if (rawOut.rAddr) {
        box.pinRRow = [
          { id: genId('el'), kind: 'ELEMENT', type: 'NO', address: String(rawOut.rAddr) },
        ];
      }
      if (S5_COUNTER_BOX_TYPES.includes(box.type)) {
        if (pinInputs?.S?.length) {
          box.pinSRow = pinInputs.S.map(convertLegacyEl);
        } else if (rawOut.sAddr) {
          box.pinSRow = [
            { id: genId('el'), kind: 'ELEMENT', type: 'NO', address: String(rawOut.sAddr) },
          ];
        }
        if (box.type === 'S_CUD') {
          if (pinInputs?.CD?.length) {
            box.pinCDRow = pinInputs.CD.map(convertLegacyEl);
          } else if (rawOut.cdAddr) {
            box.pinCDRow = [
              { id: genId('el'), kind: 'ELEMENT', type: 'NO', address: String(rawOut.cdAddr) },
            ];
          }
        }
      }
      delete box.pin2;
      delete box.pinS;
      delete box.pinCD;

      return {
        id: genId('net'),
        title: typeof ln.title === 'string' ? ln.title : `Network ${idx + 1}`,
        comment: '',
        nodes: [box],
      };
    }

    const nodes: LadderNode[] = [];
    nodes.push(...branchesToNodes(branches));

    if (outputs.length === 1) {
      nodes.push(convertLegacyEl(outputs[0]));
    } else if (outputs.length > 1) {
      nodes.push({
        id: genId('br'),
        kind: 'BRANCH',
        branches: outputs.map((o) => [convertLegacyEl(o)]),
      });
    }

    return {
      id: genId('net'),
      title: typeof ln.title === 'string' ? ln.title : `Network ${idx + 1}`,
      comment: '',
      nodes,
    };
  });

  return {
    networks: migrateNetworks(networks),
    symbols: (obj.symbols as Record<string, string>) || {},
    words: (obj.MW as Record<string, number>) || undefined,
  };
}
