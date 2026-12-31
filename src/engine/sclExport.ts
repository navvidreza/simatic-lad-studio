import {
  BranchNode,
  ElementNode,
  LadderNode,
  Network,
  Pin2Config,
} from '../types/plc';
import {
  CMP_OPS,
  getAnalogParams,
  getTimerPresetMs,
  normalizeAddress,
  parseBitAddress,
  toInt16,
} from './plcEngine';
import { AwlExportProject, sanitizeAscii, sanitizeAwlFilename } from './awlExport';

/**
 * TIA Portal SCL external-source export (.scl) for S7-1200 / S7-1500.
 *
 * The universal ladder program is converted to one FUNCTION_BLOCK
 * "LAD_Program" (multi-instance IEC timers/counters and static state for
 * edges, S5 counters and analog FBs), its instance DATA_BLOCK
 * "LAD_Program_DB", and ORGANIZATION_BLOCK "Main" calling the DB.
 * Import via PLC > External source files > Add new external file, then
 * right-click > Generate blocks from source. This overwrites "Main".
 *
 * Power flow is modelled with Bool temp variables, mirroring
 * evaluateProgram() in plcEngine.ts: primary pin rows, secondary pin rows,
 * branch-leg OR, unclosed-branch legs ignored, EN-gated boxes, S5 timer /
 * counter semantics, analog FB state, jumps via GOTO.
 *
 * Anything that cannot be converted exactly is reported in `unsupported`
 * (and in the file header) instead of being silently dropped.
 */

export interface SclUnsupported {
  /** 1-based network number the warning belongs to. */
  network: number;
  message: string;
}

export interface SclExportResult {
  /** Pure ASCII SCL external source text using CRLF (\r\n) line endings. */
  content: string;
  /** Sanitized ASCII filename ending with -OB1-TIA-SCL.scl. */
  filename: string;
  /** Unsupported elements / approximations, never silently dropped. */
  unsupported: SclUnsupported[];
  /** Sorted 1-based network numbers that appear in `unsupported`. */
  stlNetworks: number[];
}

const CRLF = '\r\n';

/** Sanitizes a project name into an ASCII filename ending in -OB1-TIA-SCL.scl. */
export function sanitizeSclFilename(projectName: string): string {
  return sanitizeAwlFilename(projectName).replace(/-OB1\.awl$/, '-OB1-TIA-SCL.scl');
}

/* ------------------------------------------------------------------ */
/* Small formatting helpers                                            */
/* ------------------------------------------------------------------ */

function fmtReal(v: number): string {
  if (!Number.isFinite(v)) return '0.0';
  if (v === 0) return '0.0';
  const s = String(v);
  if (/^-?\d+$/.test(s)) return `${s}.0`;
  if (/e/i.test(s)) {
    const [mant, exp] = s.split(/e/i);
    return `${mant.includes('.') ? mant : `${mant}.0`}E${exp}`;
  }
  return s;
}

function fmtTimeLiteral(ms: number): string {
  const v = Math.max(0, Math.round(ms));
  if (v >= 3600000 && v % 3600000 === 0) return `T#${v / 3600000}H`;
  if (v >= 60000 && v % 60000 === 0) return `T#${v / 60000}M`;
  if (v >= 1000 && v % 1000 === 0) return `T#${v / 1000}S`;
  return `T#${v}MS`;
}

function clampPresetValue(el: ElementNode): number {
  const raw = el.presetValue ?? 5;
  if (!Number.isFinite(raw)) return 5;
  return Math.max(0, Math.min(999, Math.trunc(raw)));
}

const SCL_RESERVED = new Set([
  'IF', 'THEN', 'ELSE', 'ELSIF', 'END_IF', 'FOR', 'TO', 'BY', 'DO', 'END_FOR',
  'WHILE', 'END_WHILE', 'REPEAT', 'UNTIL', 'END_REPEAT', 'CASE', 'OF',
  'END_CASE', 'GOTO', 'RETURN', 'EXIT', 'CONTINUE', 'BEGIN', 'END', 'VAR',
  'VAR_TEMP', 'VAR_INPUT', 'VAR_OUTPUT', 'VAR_IN_OUT', 'END_VAR', 'FUNCTION',
  'FUNCTION_BLOCK', 'END_FUNCTION_BLOCK', 'ORGANIZATION_BLOCK',
  'END_ORGANIZATION_BLOCK', 'DATA_BLOCK', 'END_DATA_BLOCK', 'TRUE', 'FALSE',
  'AND', 'OR', 'XOR', 'NOT', 'MOD', 'DIV', 'VERSION', 'TITLE', 'AUTHOR',
  'FAMILY', 'NAME', 'CONST', 'END_CONST', 'STRUCT', 'END_STRUCT', 'ARRAY',
  'AT', 'WITH', 'REGION', 'END_REGION',
]);

/** Maps an app jump label (e.g. LBL1) to a valid SCL label identifier. */
function sclLabelName(raw: string): string {
  let s = sanitizeAscii(normalizeAddress(raw)).toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  s = s.replace(/^_+|_+$/g, '');
  if (!s) s = 'LBL1';
  if (/^\d/.test(s)) s = `L_${s}`;
  if (SCL_RESERVED.has(s)) s = `L_${s}`;
  return s.slice(0, 48);
}

/* ------------------------------------------------------------------ */
/* Operands                                                            */
/* ------------------------------------------------------------------ */

type Operand =
  | { kind: 'empty' }
  | { kind: 'literal'; value: number; isFloat: boolean }
  | { kind: 'mw' | 'md'; n: number; key: string }
  | { kind: 'piw' | 'pqw'; n: number }
  | { kind: 'counter' | 'timer'; n: number; key: string }
  | { kind: 'bit'; addr: string }
  | { kind: 'invalid'; raw: string };

function parseOperand(raw: string | undefined): Operand {
  const s = normalizeAddress(raw || '').replace(/^%/, '').replace(/\s+/g, '');
  if (!s) return { kind: 'empty' };
  if (/^[+-]?(\d+(\.\d*)?|\.\d+)(E[+-]?\d+)?$/.test(s)) {
    return { kind: 'literal', value: parseFloat(s), isFloat: /[.E]/.test(s) };
  }
  let m = /^(MW|MD)(\d+)$/.exec(s);
  if (m) return { kind: m[1] === 'MW' ? 'mw' : 'md', n: parseInt(m[2], 10), key: s };
  m = /^(PIW|IW|AIW)(\d+)$/.exec(s);
  if (m) return { kind: 'piw', n: parseInt(m[2], 10) };
  m = /^(PQW|QW|AQW)(\d+)$/.exec(s);
  if (m) return { kind: 'pqw', n: parseInt(m[2], 10) };
  m = /^C(\d+)$/.exec(s);
  if (m) return { kind: 'counter', n: parseInt(m[1], 10), key: s };
  m = /^T(\d+)$/.exec(s);
  if (m) return { kind: 'timer', n: parseInt(m[1], 10), key: s };
  if (parseBitAddress(s) || s === 'BR') return { kind: 'bit', addr: s };
  return { kind: 'invalid', raw: s };
}

interface SlotInfo {
  key: string; // MW20 / MD20
  kind: 'MW' | 'MD';
  n: number;
  real: boolean;
  int: boolean;
  firstNetwork: number;
  /** %MD byte address holding the value when real or remapped MD. */
  mdAddr: number;
  remapped: boolean;
}

type TimerMode = 'PULSE' | 'PEXT' | 'ODT' | 'ODTS' | 'OFFDT' | 'TP';
const TIMER_MODE: Record<string, TimerMode> = {
  S_PULSE: 'PULSE', SP_COIL: 'PULSE',
  S_PEXT: 'PEXT', SE_COIL: 'PEXT',
  S_ODT: 'ODT', SD_COIL: 'ODT', TON: 'ODT',
  S_ODTS: 'ODTS', SS_COIL: 'ODTS',
  S_OFFDT: 'OFFDT', SF_COIL: 'OFFDT', TOF: 'OFFDT',
  TP: 'TP',
};
const TIMER_INST_TYPE: Record<TimerMode, string> = {
  PULSE: 'TP', PEXT: 'TP', TP: 'TP', ODT: 'TON', ODTS: 'TONR', OFFDT: 'TOF',
};
const S5_TIMER_BOXES = new Set(['S_PULSE', 'S_PEXT', 'S_ODT', 'S_ODTS', 'S_OFFDT']);
const S5_TIMER_COILS = new Set(['SP_COIL', 'SE_COIL', 'SD_COIL', 'SS_COIL', 'SF_COIL']);
const IEC_TIMERS = new Set(['TON', 'TOF', 'TP']);
const S5_COUNTER_BOXES = new Set(['S_CU', 'S_CD', 'S_CUD']);
const S5_COUNTER_COILS = new Set(['SC_COIL', 'CU_COIL', 'CD_COIL']);

interface TimerInfo {
  key: string; // T1
  instName: string;
  instType: string; // TON / TOF / TP / TONR
  firstMode: TimerMode;
  drivers: number;
  modes: Set<TimerMode>;
  resetConnected: boolean;
  qName: string;
  etName: string;
  rawQName?: string;
  latchName?: string;
  prevName?: string;
  inhibitName?: string;
}

interface CounterInfo {
  key: string; // C1
  kind: 'S5' | 'CTU' | 'CTD';
  instName: string;
  drivers: number;
  kinds: Set<string>;
  qName: string;
  cvName: string;
}

interface LabelInfo {
  raw: string;
  sclName: string;
  /** 0-based network index of the first LBL definition, -1 if none. */
  networkIndex: number;
  definitions: number;
}

interface Ctx {
  networks: Network[];
  warnings: SclUnsupported[];
  warnKeys: Set<string>;
  currentNetwork: number;
  statics: string[];
  staticNames: Set<string>;
  temps: Map<string, string>;
  tempSeq: number;
  elemSeq: number;
  slots: Map<string, SlotInfo>;
  remaps: string[];
  timers: Map<string, TimerInfo>;
  counters: Map<string, CounterInfo>;
  labels: Map<string, LabelInfo>;
  jumpTargets: Set<string>;
  brUsed: boolean;
  /** M-area bytes used by bit operands (for overlap checks). */
  mBitBytes: Set<number>;
  iBitBytes: Set<number>;
  qBitBytes: Set<number>;
  iwUsed: Map<number, number>;
  qwUsed: Map<number, number>;
}

function warn(ctx: Ctx, message: string, global = false): void {
  const key = global ? `g:${message}` : `${ctx.currentNetwork}:${message}`;
  if (ctx.warnKeys.has(key)) return;
  ctx.warnKeys.add(key);
  ctx.warnings.push({ network: ctx.currentNetwork, message });
}

function declareStatic(ctx: Ctx, name: string, decl: string): void {
  if (ctx.staticNames.has(name)) return;
  ctx.staticNames.add(name);
  ctx.statics.push(decl);
}

function declareTemp(ctx: Ctx, name: string, type: string): string {
  if (!ctx.temps.has(name)) ctx.temps.set(name, type);
  return name;
}

function newTemp(ctx: Ctx, prefix: string): string {
  ctx.tempSeq += 1;
  return declareTemp(ctx, `${prefix}_${ctx.tempSeq}`, 'Bool');
}

/* ------------------------------------------------------------------ */
/* Pre-scan: slots, timer/counter drivers, labels, address usage       */
/* ------------------------------------------------------------------ */

function getSlot(ctx: Ctx, op: Operand, network: number): SlotInfo | null {
  if (op.kind !== 'mw' && op.kind !== 'md') return null;
  let slot = ctx.slots.get(op.key);
  if (!slot) {
    slot = {
      key: op.key, kind: op.kind === 'mw' ? 'MW' : 'MD', n: op.n,
      real: false, int: false, firstNetwork: network, mdAddr: op.n, remapped: false,
    };
    ctx.slots.set(op.key, slot);
  }
  return slot;
}

function markOperand(ctx: Ctx, raw: string | undefined, mode: 'real' | 'int', network: number): void {
  const op = parseOperand(raw);
  const slot = getSlot(ctx, op, network);
  if (slot) slot[mode] = true;
  if (op.kind === 'piw' && !ctx.iwUsed.has(op.n)) ctx.iwUsed.set(op.n, network);
  if (op.kind === 'pqw' && !ctx.qwUsed.has(op.n)) ctx.qwUsed.set(op.n, network);
}

function noteBitUsage(ctx: Ctx, raw: string | undefined): void {
  const s = normalizeAddress(raw || '');
  if (s === 'BR') { ctx.brUsed = true; return; }
  const p = parseBitAddress(s);
  if (!p) return;
  if (p.kind === 'M') ctx.mBitBytes.add(p.byte);
  else if (p.kind === 'I') ctx.iBitBytes.add(p.byte);
  else ctx.qBitBytes.add(p.byte);
}

interface MoveRef { in1?: string; out?: string; network: number }

function visitElement(ctx: Ctx, el: ElementNode, network: number, ignored: boolean, moves: MoveRef[]): void {
  const t = el.type;
  noteBitUsage(ctx, el.address);
  noteBitUsage(ctx, el.edgeBit);
  noteBitUsage(ctx, el.pin2?.address);
  noteBitUsage(ctx, el.pinS?.address);
  noteBitUsage(ctx, el.pinCD?.address);
  noteBitUsage(ctx, el.analog?.resetAddr);
  if (t === 'SAVE') ctx.brUsed = true;

  // Numeric operand contexts (REAL vs INT slot classification).
  switch (t) {
    case 'CMP_EQ': case 'CMP_NE': case 'CMP_GT': case 'CMP_LT': case 'CMP_GE': case 'CMP_LE':
      markOperand(ctx, el.in1, 'int', network); markOperand(ctx, el.in2, 'int', network); break;
    case 'INV_I': case 'NEG_I': case 'BCD_I': case 'I_BCD':
      markOperand(ctx, el.in1, 'int', network); markOperand(ctx, el.out, 'int', network); break;
    case 'ADD_I': case 'SUB_I': case 'MUL_I': case 'DIV_I':
    case 'WAND_W': case 'WOR_W': case 'WXOR_W': case 'SHL_W': case 'SHR_W':
      markOperand(ctx, el.in1, 'int', network); markOperand(ctx, el.in2, 'int', network);
      markOperand(ctx, el.out, 'int', network); break;
    case 'ADD_R': case 'SUB_R': case 'MUL_R': case 'DIV_R':
      markOperand(ctx, el.in1, 'real', network); markOperand(ctx, el.in2, 'real', network);
      markOperand(ctx, el.out, 'real', network); break;
    case 'MOVE':
      moves.push({ in1: el.in1, out: el.out, network }); break;
    case 'SCALE':
      markOperand(ctx, el.in1, 'int', network); markOperand(ctx, el.out, 'real', network); break;
    case 'UNSCALE':
      markOperand(ctx, el.in1, 'real', network); markOperand(ctx, el.out, 'int', network); break;
    case 'LIMIT': case 'FILTER': case 'RAMP': case 'AVG': case 'TOTALIZER':
      markOperand(ctx, el.in1, 'real', network); markOperand(ctx, el.out, 'real', network); break;
    case 'HYSTERESIS':
      markOperand(ctx, el.in1, 'real', network); markOperand(ctx, el.out, 'int', network); break;
    case 'PID':
      markOperand(ctx, el.in1, 'real', network); markOperand(ctx, el.in2, 'real', network);
      markOperand(ctx, el.out, 'real', network); break;
    case 'TON': case 'TOF': case 'TP': case 'CTU': case 'CTD':
      markOperand(ctx, el.out, 'int', network); break;
    default:
      break;
  }

  if (t === 'LBL') {
    const raw = normalizeAddress(el.address) || 'LBL1';
    let info = ctx.labels.get(raw);
    if (!info) {
      info = { raw, sclName: sclLabelName(raw), networkIndex: network - 1, definitions: 0 };
      ctx.labels.set(raw, info);
    }
    info.definitions += 1;
  }
  if (t === 'JMP' || t === 'JMPN') {
    ctx.jumpTargets.add(normalizeAddress(el.address) || 'LBL1');
  }

  if (ignored) return;

  const mode = TIMER_MODE[t];
  if (mode) {
    const key = normalizeAddress(el.address) || 'T0';
    let info = ctx.timers.get(key);
    if (!info) {
      info = {
        key, instName: `tmr_${key}`, instType: TIMER_INST_TYPE[mode], firstMode: mode,
        drivers: 0, modes: new Set(), resetConnected: false,
        qName: `tmr_${key}_q`, etName: `tmr_${key}_et`,
      };
      ctx.timers.set(key, info);
    }
    info.drivers += 1;
    info.modes.add(mode);
    if (!S5_TIMER_COILS.has(t) && ((el.pinRRow && el.pinRRow.length > 0) || el.pin2?.address)) {
      info.resetConnected = true;
    }
  }

  if (S5_COUNTER_BOXES.has(t) || S5_COUNTER_COILS.has(t) || t === 'CTU' || t === 'CTD') {
    const key = normalizeAddress(el.address) || 'C0';
    const kind = t === 'CTU' ? 'CTU' : t === 'CTD' ? 'CTD' : 'S5';
    let info = ctx.counters.get(key);
    if (!info) {
      info = {
        key, kind, instName: `cnt_${key}`, drivers: 0, kinds: new Set(),
        qName: `cnt_${key}_q`, cvName: `cnt_${key}_cv`,
      };
      ctx.counters.set(key, info);
    }
    info.drivers += 1;
    info.kinds.add(kind);
  }
}

function walkNodes(ctx: Ctx, nodes: LadderNode[], network: number, ignored: boolean, moves: MoveRef[]): void {
  for (const node of nodes) {
    if (node.kind === 'BRANCH') {
      node.branches.forEach((leg, legIdx) => {
        const legIgnored = ignored || (node.closed === false && legIdx > 0);
        walkNodes(ctx, leg, network, legIgnored, moves);
      });
    } else {
      // Pin-row elements are evaluated before the box itself.
      for (const row of [node.pinInRow, node.pinSRow, node.pinRRow, node.pinCDRow]) {
        if (row) walkNodes(ctx, row, network, ignored, moves);
      }
      visitElement(ctx, node, network, ignored, moves);
    }
  }
}

function resolveSlots(ctx: Ctx): void {
  const usedBytes = new Set<number>(ctx.mBitBytes);
  const slots = [...ctx.slots.values()].sort((a, b) => a.n - b.n || a.key.localeCompare(b.key));

  // INT MW slots stay at %MWn; warn where they share bytes with M bits
  // (the simulator keeps word slots and marker bits separate).
  for (const slot of slots) {
    if (slot.kind === 'MW' && !slot.real) {
      const overlap = [slot.n, slot.n + 1].filter((b) => ctx.mBitBytes.has(b));
      if (overlap.length > 0) {
        ctx.currentNetwork = slot.firstNetwork;
        warn(ctx, `${slot.key} overlaps M-bit byte(s) ${overlap.join(', ')}: in the CPU they share memory, in the simulator they are separate.`, true);
      }
      usedBytes.add(slot.n); usedBytes.add(slot.n + 1);
    }
  }

  const allocateMd = (): number => {
    let candidate = 1000;
    while ([0, 1, 2, 3].some((i) => usedBytes.has(candidate + i))) candidate += 4;
    for (let i = 0; i < 4; i++) usedBytes.add(candidate + i);
    return candidate;
  };

  // MD slots keep %MDn unless they overlap other M-area usage.
  for (const slot of slots) {
    if (slot.kind !== 'MD') continue;
    const bytes = [0, 1, 2, 3].map((i) => slot.n + i);
    if (bytes.some((b) => usedBytes.has(b))) {
      slot.mdAddr = allocateMd();
      slot.remapped = true;
      ctx.remaps.push(`${slot.key} (${slot.real ? 'REAL' : 'INT'}, overlaps other M-area usage) -> %MD${slot.mdAddr}`);
      ctx.currentNetwork = slot.firstNetwork;
      warn(ctx, `${slot.key} overlaps other M-area usage and was remapped to %MD${slot.mdAddr} (simulator slots are separate).`, true);
    } else {
      slot.mdAddr = slot.n;
      bytes.forEach((b) => usedBytes.add(b));
    }
    if (slot.real && slot.int) {
      ctx.currentNetwork = slot.firstNetwork;
      warn(ctx, `${slot.key} is used as both REAL and INT; stored as REAL at %MD${slot.mdAddr}, INT accesses convert with truncation.`, true);
    }
  }

  // REAL MW slots always move to a non-overlapping %MD (a REAL does not
  // fit in %MWn and must not overlap neighbouring slots).
  for (const slot of slots) {
    if (slot.kind !== 'MW' || !slot.real) continue;
    slot.mdAddr = allocateMd();
    slot.remapped = true;
    ctx.remaps.push(`${slot.key} (REAL) -> %MD${slot.mdAddr}`);
    if (slot.int) {
      ctx.currentNetwork = slot.firstNetwork;
      warn(ctx, `${slot.key} is used as both REAL and INT; stored as REAL at %MD${slot.mdAddr}, INT accesses convert with truncation.`, true);
    }
  }

  for (const [n, network] of ctx.iwUsed) {
    if (ctx.iBitBytes.has(n) || ctx.iBitBytes.has(n + 1)) {
      ctx.currentNetwork = network;
      warn(ctx, `%IW${n} shares bytes with I-bit operands in the CPU (simulator keeps analog inputs separate).`, true);
    }
  }
  for (const [n, network] of ctx.qwUsed) {
    if (ctx.qBitBytes.has(n) || ctx.qBitBytes.has(n + 1)) {
      ctx.currentNetwork = network;
      warn(ctx, `%QW${n} shares bytes with Q-bit operands in the CPU (simulator keeps analog outputs separate).`, true);
    }
  }
}

function declareTimerCounterStatics(ctx: Ctx): void {
  for (const info of ctx.timers.values()) {
    declareStatic(ctx, info.instName,
      `   ${info.instName} {InstructionName := '${info.instType}'; LibVersion := '1.0'} : ${info.instType}; // ${info.key}`);
    declareStatic(ctx, info.qName, `   ${info.qName} : Bool;`);
    declareStatic(ctx, info.etName, `   ${info.etName} : Time;`);
    if (info.modes.has('ODTS')) {
      info.latchName = `tmr_${info.key}_latch`;
      info.prevName = `tmr_${info.key}_prev`;
      declareStatic(ctx, info.latchName, `   ${info.latchName} : Bool;`);
      declareStatic(ctx, info.prevName, `   ${info.prevName} : Bool;`);
    }
    const needsMask = info.resetConnected &&
      [...info.modes].some((m) => m === 'OFFDT' || m === 'PULSE' || m === 'PEXT' || m === 'TP');
    if (needsMask) {
      info.rawQName = `tmr_${info.key}_rawq`;
      info.inhibitName = `tmr_${info.key}_inhibit`;
      declareStatic(ctx, info.rawQName, `   ${info.rawQName} : Bool;`);
      declareStatic(ctx, info.inhibitName, `   ${info.inhibitName} : Bool;`);
    }
    if (info.modes.size > 1) {
      ctx.currentNetwork = 1;
      warn(ctx, `Timer ${info.key} is driven with different modes (${[...info.modes].join(', ')}); one ${info.instType} instance is used, behaviour is an approximation.`, true);
    }
  }
  for (const info of ctx.counters.values()) {
    if (info.kind === 'S5') {
      declareStatic(ctx, info.cvName, `   ${info.cvName} : Int; // ${info.key} CV (S5 counter emulation)`);
      declareStatic(ctx, info.qName, `   ${info.qName} : Bool;`);
      for (const suffix of ['cuprev', 'cdprev', 'sprev']) {
        declareStatic(ctx, `cnt_${info.key}_${suffix}`, `   cnt_${info.key}_${suffix} : Bool;`);
      }
    } else {
      const type = info.kind === 'CTU' ? 'CTU_INT' : 'CTD_INT';
      declareStatic(ctx, info.instName,
        `   ${info.instName} {InstructionName := '${info.kind}'; LibVersion := '1.0'} : ${type}; // ${info.key}`);
      declareStatic(ctx, info.qName, `   ${info.qName} : Bool;`);
      declareStatic(ctx, info.cvName, `   ${info.cvName} : Int;`);
    }
    if (info.kinds.size > 1) {
      ctx.currentNetwork = 1;
      warn(ctx, `Counter ${info.key} mixes S5 and IEC counter types; one implementation (${info.kind}) is used, Q behaviour is an approximation.`, true);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Operand read / write expressions                                    */
/* ------------------------------------------------------------------ */

function T(ctx: Ctx, name: string, type: string): string {
  return `#${declareTemp(ctx, name, type)}`;
}

function slotOf(ctx: Ctx, op: Operand): SlotInfo | null {
  if (op.kind !== 'mw' && op.kind !== 'md') return null;
  return ctx.slots.get(op.key) ?? null;
}

function truncRealToIntExpr(realExpr: string): string {
  return `DINT_TO_INT(TRUNC(LIMIT(MN := -32768.0, IN := ${realExpr}, MX := 32767.0)))`;
}

function readIntExpr(ctx: Ctx, raw: string | undefined, what: string): string {
  const op = parseOperand(raw);
  switch (op.kind) {
    case 'literal': return String(toInt16(op.value));
    case 'mw': {
      const slot = slotOf(ctx, op);
      if (slot?.real) return truncRealToIntExpr(`DWORD_TO_REAL(%MD${slot.mdAddr})`);
      return `WORD_TO_INT(%MW${op.n})`;
    }
    case 'md': {
      const slot = slotOf(ctx, op);
      if (slot?.real) return truncRealToIntExpr(`DWORD_TO_REAL(%MD${slot.mdAddr})`);
      // Low word of the DWORD slot (big-endian M area), wrapped to INT.
      return `WORD_TO_INT(%MW${(slot?.mdAddr ?? op.n) + 2})`;
    }
    case 'piw': return `WORD_TO_INT(%IW${op.n})`;
    case 'pqw': return `WORD_TO_INT(%QW${op.n})`;
    case 'counter': {
      const info = ctx.counters.get(op.key);
      if (info) return `#${info.cvName}`;
      warn(ctx, `${what}: counter ${op.key} has no driving element; CV read as 0.`, true);
      return '0';
    }
    case 'timer': {
      const info = ctx.timers.get(op.key);
      if (info) return `DINT_TO_INT(TIME_TO_DINT(#${info.etName}) / 100)`;
      warn(ctx, `${what}: timer ${op.key} has no driving element; ET read as 0.`, true);
      return '0';
    }
    case 'empty':
      warn(ctx, `${what}: empty operand treated as 0.`, true);
      return '0';
    default:
      warn(ctx, `${what}: operand "${normalizeAddress(raw || '')}" is not a numeric operand; treated as 0.`, true);
      return '0';
  }
}

function readRealExpr(ctx: Ctx, raw: string | undefined, what: string): string {
  const op = parseOperand(raw);
  switch (op.kind) {
    case 'literal': return fmtReal(op.value);
    case 'mw': {
      const slot = slotOf(ctx, op);
      if (slot?.real) return `DWORD_TO_REAL(%MD${slot.mdAddr})`;
      return `INT_TO_REAL(WORD_TO_INT(%MW${op.n}))`;
    }
    case 'md': {
      const slot = slotOf(ctx, op);
      if (slot?.real) return `DWORD_TO_REAL(%MD${slot.mdAddr})`;
      return `DINT_TO_REAL(DWORD_TO_DINT(%MD${slot?.mdAddr ?? op.n}))`;
    }
    case 'piw': return `INT_TO_REAL(WORD_TO_INT(%IW${op.n}))`;
    case 'pqw': return `INT_TO_REAL(WORD_TO_INT(%QW${op.n}))`;
    case 'counter': {
      const info = ctx.counters.get(op.key);
      if (info) return `INT_TO_REAL(#${info.cvName})`;
      warn(ctx, `${what}: counter ${op.key} has no driving element; CV read as 0.`, true);
      return '0.0';
    }
    case 'timer': {
      const info = ctx.timers.get(op.key);
      if (info) return `DINT_TO_REAL(TIME_TO_DINT(#${info.etName}) / 100)`;
      warn(ctx, `${what}: timer ${op.key} has no driving element; ET read as 0.`, true);
      return '0.0';
    }
    case 'empty':
      warn(ctx, `${what}: empty operand treated as 0.0.`, true);
      return '0.0';
    default:
      warn(ctx, `${what}: operand "${normalizeAddress(raw || '')}" is not a numeric operand; treated as 0.0.`, true);
      return '0.0';
  }
}

function writeIntStmts(ctx: Ctx, raw: string | undefined, expr: string, what: string): string[] {
  const op = parseOperand(raw);
  switch (op.kind) {
    case 'mw': {
      if (op.n % 2 !== 0) {
        warn(ctx, `${what}: odd word address ${op.key} is not written (simulator ignores odd MW/MD writes).`, true);
        return [`// ${what}: write to odd address ${op.key} skipped`];
      }
      const slot = slotOf(ctx, op);
      if (slot?.real) return [`%MD${slot.mdAddr} := REAL_TO_DWORD(INT_TO_REAL(${expr}));`];
      return [`%MW${op.n} := INT_TO_WORD(${expr});`];
    }
    case 'md': {
      if (op.n % 2 !== 0) {
        warn(ctx, `${what}: odd dword address ${op.key} is not written (simulator ignores odd MW/MD writes).`, true);
        return [`// ${what}: write to odd address ${op.key} skipped`];
      }
      const slot = slotOf(ctx, op);
      if (slot?.real) return [`%MD${slot.mdAddr} := REAL_TO_DWORD(INT_TO_REAL(${expr}));`];
      return [`%MD${slot?.mdAddr ?? op.n} := DINT_TO_DWORD(INT_TO_DINT(${expr}));`];
    }
    case 'pqw': return [`%QW${op.n} := INT_TO_WORD(${expr});`];
    case 'piw':
      warn(ctx, `${what}: write to analog input PIW${op.n} ignored (inputs are read-only).`, true);
      return [`// ${what}: write to PIW${op.n} skipped (read-only)`];
    case 'empty':
      warn(ctx, `${what}: no output operand connected; result is not stored.`, true);
      return [`// ${what}: no output operand, result discarded`];
    default:
      warn(ctx, `${what}: output operand "${normalizeAddress(raw || '')}" cannot be written; result is not stored.`, true);
      return [`// ${what}: output operand not writable, result discarded`];
  }
}

function writeRealStmts(ctx: Ctx, raw: string | undefined, expr: string, what: string): string[] {
  const op = parseOperand(raw);
  switch (op.kind) {
    case 'mw': {
      const slot = slotOf(ctx, op);
      if (slot?.real) return [`%MD${slot.mdAddr} := REAL_TO_DWORD(${expr});`];
      if (op.n % 2 !== 0) {
        warn(ctx, `${what}: odd word address ${op.key} is not written (simulator ignores odd MW/MD writes).`, true);
        return [`// ${what}: write to odd address ${op.key} skipped`];
      }
      return [`%MW${op.n} := INT_TO_WORD(${truncRealToIntExpr(`(${expr})`)});`];
    }
    case 'md': {
      const slot = slotOf(ctx, op);
      if (slot?.real) return [`%MD${slot.mdAddr} := REAL_TO_DWORD(${expr});`];
      if (op.n % 2 !== 0) {
        warn(ctx, `${what}: odd dword address ${op.key} is not written (simulator ignores odd MW/MD writes).`, true);
        return [`// ${what}: write to odd address ${op.key} skipped`];
      }
      return [`%MD${slot?.mdAddr ?? op.n} := DINT_TO_DWORD(TRUNC(${expr}));`];
    }
    case 'pqw':
      return [`%QW${op.n} := INT_TO_WORD(${truncRealToIntExpr(`(${expr})`)});`];
    case 'piw':
      warn(ctx, `${what}: write to analog input PIW${op.n} ignored (inputs are read-only).`, true);
      return [`// ${what}: write to PIW${op.n} skipped (read-only)`];
    case 'empty':
      warn(ctx, `${what}: no output operand connected; result is not stored.`, true);
      return [`// ${what}: no output operand, result discarded`];
    default:
      warn(ctx, `${what}: output operand "${normalizeAddress(raw || '')}" cannot be written; result is not stored.`, true);
      return [`// ${what}: output operand not writable, result discarded`];
  }
}

/* ------------------------------------------------------------------ */
/* Bit operands                                                        */
/* ------------------------------------------------------------------ */

function bitExpr(ctx: Ctx, raw: string | undefined): string {
  const s = normalizeAddress(raw || '');
  if (s === 'BR') { ctx.brUsed = true; return '#br'; }
  const p = parseBitAddress(s);
  if (p) return `%${p.kind}${p.byte}.${p.bit}`;
  if (/^T\d+$/.test(s)) {
    const info = ctx.timers.get(s);
    if (info) return `#${info.qName}`;
    warn(ctx, `Contact ${s}: timer has no driving element; read as FALSE.`, true);
    return 'FALSE';
  }
  if (/^C\d+$/.test(s)) {
    const info = ctx.counters.get(s);
    if (info) return `#${info.qName}`;
    warn(ctx, `Contact ${s}: counter has no driving element; read as FALSE.`, true);
    return 'FALSE';
  }
  warn(ctx, `Contact operand "${s || '(empty)'}" is not a bit address; read as FALSE.`, true);
  return 'FALSE';
}

function bitLvalue(ctx: Ctx, raw: string | undefined): string | null {
  const s = normalizeAddress(raw || '');
  if (s === 'BR') { ctx.brUsed = true; return '#br'; }
  const p = parseBitAddress(s);
  if (p) return `%${p.kind}${p.byte}.${p.bit}`;
  return null;
}

function bitWriteStmts(ctx: Ctx, raw: string | undefined, expr: string, what: string): string[] {
  const lv = bitLvalue(ctx, raw);
  if (!lv) {
    warn(ctx, `${what}: output operand "${normalizeAddress(raw || '') || '(empty)'}" is not a writable bit; write skipped.`, true);
    return [`// ${what}: bit write skipped (operand not writable)`];
  }
  if (lv.startsWith('%I')) {
    warn(ctx, `${what}: coil writes to input ${lv}; the CPU overwrites the input image every scan.`, true);
  }
  return [`${lv} := ${expr};`];
}

/** Lvalue holding the previous state for edge elements. */
function edgeStorage(ctx: Ctx, el: ElementNode): string {
  const raw = (el.edgeBit || '').trim();
  if (raw) {
    const lv = bitLvalue(ctx, raw);
    if (lv) return lv;
    warn(ctx, `${el.type}: edge memory "${normalizeAddress(raw)}" is not a writable bit; a static Bool is used instead.`, true);
  }
  const name = `edge_${ctx.elemSeq}`;
  declareStatic(ctx, name, `   ${name} : Bool; // ${el.type} edge memory`);
  return `#${name}`;
}

/* ------------------------------------------------------------------ */
/* Pin rows                                                            */
/* ------------------------------------------------------------------ */

interface PinResult { lines: string[]; expr: string }

function evalPrimaryPin(
  ctx: Ctx, row: LadderNode[] | undefined, powerVar: string, fromLeftRail: boolean
): PinResult {
  if (row === undefined) return { lines: [], expr: powerVar };
  if (row.length === 0) return { lines: [], expr: fromLeftRail ? 'FALSE' : powerVar };
  const temp = newTemp(ctx, 'pin');
  return {
    lines: [`#${temp} := ${powerVar};`, ...emitSeries(ctx, row, `#${temp}`, fromLeftRail)],
    expr: `#${temp}`,
  };
}

function evalSecondaryPin(
  ctx: Ctx, row: LadderNode[] | undefined, legacy: Pin2Config | undefined
): PinResult {
  if (row !== undefined) {
    if (row.length === 0) return { lines: [], expr: 'FALSE' };
    const temp = newTemp(ctx, 'pin');
    return {
      lines: [`#${temp} := TRUE;`, ...emitSeries(ctx, row, `#${temp}`, true)],
      expr: `#${temp}`,
    };
  }
  if (legacy?.address) {
    const bit = bitExpr(ctx, legacy.address);
    return { lines: [], expr: legacy.contactType === 'NC' ? `NOT (${bit})` : bit };
  }
  return { lines: [], expr: 'FALSE' };
}

/* ------------------------------------------------------------------ */
/* Timers: S5 -> IEC instances (SD->TON, SS->TONR+latch, SF->TOF,      */
/* SP/SE->TP), IEC TON/TOF/TP direct.                                  */
/* ------------------------------------------------------------------ */

function boxOutLines(
  ctx: Ctx, el: ElementNode, qExpr: string, valueLines: string[], valueExpr: string
): string[] {
  const op = parseOperand(el.out);
  if (op.kind === 'empty') return [];
  if (op.kind === 'bit') return bitWriteStmts(ctx, el.out, qExpr, el.type);
  return [...valueLines, ...writeIntStmts(ctx, el.out, valueExpr, el.type)];
}

function emitTimer(ctx: Ctx, el: ElementNode, P: string, fromLeftRail: boolean): string[] {
  const mode = TIMER_MODE[el.type];
  const key = normalizeAddress(el.address) || 'T0';
  const info = ctx.timers.get(key);
  if (!info) {
    warn(ctx, `${el.type} ${key}: timer instance missing; element skipped.`, true);
    return [`// ${el.type} ${key} skipped`, `${P} := FALSE;`];
  }
  const isCoil = S5_TIMER_COILS.has(el.type);
  const inPin = isCoil
    ? { lines: [] as string[], expr: P }
    : evalPrimaryPin(ctx, S5_TIMER_BOXES.has(el.type) ? el.pinSRow : el.pinInRow, P, fromLeftRail);
  const rstPin = isCoil
    ? { lines: [] as string[], expr: 'FALSE' }
    : evalSecondaryPin(ctx, el.pinRRow, el.pin2);
  const lines: string[] = [...inPin.lines, ...rstPin.lines];
  const inE = inPin.expr;
  const rstE = rstPin.expr;
  const pt = fmtTimeLiteral(getTimerPresetMs(el));
  const call = (inCall: string, qTarget: string, extra = '') =>
    `#${info.instName}(IN := ${inCall}, PT := ${pt}${extra}, Q => #${qTarget}, ET => #${info.etName});`;

  if (mode === 'PULSE') {
    warn(ctx, `S5 pulse timer ${key} (SP) mapped to TP: the pulse is not cut short when the input falls and cannot retrigger while running (approximation).`, true);
  }
  if (mode === 'PEXT') {
    warn(ctx, `S5 extended pulse timer ${key} (SE) mapped to TP: TP is not retriggerable while running (approximation).`, true);
  }
  if (rstE !== 'FALSE' && (mode === 'OFFDT' || mode === 'PULSE' || mode === 'PEXT' || mode === 'TP')) {
    warn(ctx, `Timer ${key} (${el.type}) reset pin: IEC ${info.instType} has no reset input; Q is masked and retriggering is inhibited until the input cycles (approximation).`, true);
  }

  if (mode === 'ODT') {
    // TON reset is exact: gating IN with NOT R resets ET and Q.
    const inCall = rstE === 'FALSE' ? inE : `(${inE}) AND NOT (${rstE})`;
    lines.push(call(inCall, info.qName));
  } else if (mode === 'ODTS') {
    // SS is exact with a latch in front of TONR: rising edge latches,
    // timing continues independent of IN until R resets.
    lines.push(`IF (${inE}) AND NOT #${info.prevName} AND NOT #${info.latchName} THEN #${info.latchName} := TRUE; END_IF;`);
    lines.push(`#${info.prevName} := ${inE};`);
    if (rstE !== 'FALSE') lines.push(`IF (${rstE}) THEN #${info.latchName} := FALSE; END_IF;`);
    const extra = info.instType === 'TONR' ? `, R := ${rstE}` : '';
    lines.push(call(`#${info.latchName}`, info.qName, extra));
  } else if (info.rawQName && info.inhibitName && rstE !== 'FALSE') {
    // TOF/TP-family reset approximation: mask Q, inhibit retrigger.
    lines.push(`IF (${rstE}) THEN #${info.inhibitName} := TRUE; END_IF;`);
    let inCall: string;
    if (mode === 'OFFDT') {
      lines.push(`IF (${inE}) THEN #${info.inhibitName} := FALSE; END_IF;`);
      inCall = `(${inE}) OR (${rstE}) OR #${info.inhibitName}`;
    } else {
      lines.push(`IF (${inE}) = FALSE THEN #${info.inhibitName} := FALSE; END_IF;`);
      inCall = `(${inE}) AND NOT (${rstE})`;
    }
    lines.push(call(inCall, info.rawQName));
    lines.push(`#${info.qName} := #${info.rawQName} AND NOT (${rstE}) AND NOT #${info.inhibitName};`);
  } else {
    const inCall = mode === 'OFFDT' || rstE === 'FALSE'
      ? inE
      : `(${inE}) AND NOT (${rstE})`;
    lines.push(call(inCall, info.qName));
  }

  lines.push(`${P} := #${info.qName};`);
  const tmpD = T(ctx, 'tmpD', 'DInt');
  lines.push(...boxOutLines(ctx, el, `#${info.qName}`,
    [`${tmpD} := TIME_TO_DINT(#${info.etName});`,
     `IF ${tmpD} > 32767 THEN ${tmpD} := 32767; END_IF;`],
    `DINT_TO_INT(${tmpD})`));
  return lines;
}

/* ------------------------------------------------------------------ */
/* Counters: S5 manual CV logic (exact), IEC CTU_INT / CTD_INT.        */
/* ------------------------------------------------------------------ */

function emitCounter(ctx: Ctx, el: ElementNode, P: string, fromLeftRail: boolean): string[] {
  const key = normalizeAddress(el.address) || 'C0';
  const info = ctx.counters.get(key);
  if (!info) {
    warn(ctx, `${el.type} ${key}: counter state missing; element skipped.`, true);
    return [`// ${el.type} ${key} skipped`, `${P} := FALSE;`];
  }
  const pv = clampPresetValue(el);
  const lines: string[] = [];
  const noPin: PinResult = { lines: [], expr: 'FALSE' };

  // Pin evaluation order follows the engine: R/LD first, then S, CU, CD.
  let rst: PinResult = noPin;
  let s: PinResult = noPin;
  let cu: PinResult = noPin;
  let cd: PinResult = noPin;
  const take = (pin: PinResult): PinResult => { lines.push(...pin.lines); return pin; };

  switch (el.type) {
    case 'S_CU':
      rst = take(evalSecondaryPin(ctx, el.pinRRow, el.pin2));
      s = take(evalSecondaryPin(ctx, el.pinSRow, el.pinS));
      cu = take(evalPrimaryPin(ctx, el.pinInRow, P, fromLeftRail));
      break;
    case 'S_CD':
      rst = take(evalSecondaryPin(ctx, el.pinRRow, el.pin2));
      s = take(evalSecondaryPin(ctx, el.pinSRow, el.pinS));
      cd = take(evalPrimaryPin(ctx, el.pinCDRow, P, fromLeftRail));
      break;
    case 'S_CUD':
      rst = take(evalSecondaryPin(ctx, el.pinRRow, el.pin2));
      s = take(evalSecondaryPin(ctx, el.pinSRow, el.pinS));
      cu = take(evalPrimaryPin(ctx, el.pinInRow, P, fromLeftRail));
      cd = take(evalSecondaryPin(ctx, el.pinCDRow, el.pinCD));
      break;
    case 'SC_COIL':
      s = { lines: [], expr: P };
      break;
    case 'CU_COIL':
      cu = { lines: [], expr: P };
      break;
    case 'CD_COIL':
      cd = { lines: [], expr: P };
      break;
    case 'CTU':
      rst = take(evalSecondaryPin(ctx, el.pinRRow, el.pin2));
      cu = take(evalPrimaryPin(ctx, el.pinInRow, P, fromLeftRail));
      break;
    case 'CTD':
      rst = take(evalSecondaryPin(ctx, el.pinRRow, el.pin2)); // LD pin
      cd = take(evalPrimaryPin(ctx, el.pinCDRow, P, fromLeftRail));
      break;
    default:
      break;
  }

  if (info.kind === 'S5') {
    // CTD on an S5 counter: LD loads PV like the S preset (approximation,
    // Q = CV > 0 instead of CV = 0; mixed-type warning already issued).
    const rstE = el.type === 'CTD' ? 'FALSE' : rst.expr;
    const sE = el.type === 'CTD' ? rst.expr : s.expr;
    lines.push(
      `IF (${rstE}) THEN`,
      `   #${info.cvName} := 0;`,
      `ELSIF (${sE}) AND NOT #cnt_${key}_sprev THEN`,
      `   #${info.cvName} := ${pv};`,
      `ELSE`,
      `   IF (${cu.expr}) AND NOT #cnt_${key}_cuprev AND #${info.cvName} < 999 THEN #${info.cvName} := #${info.cvName} + 1; END_IF;`,
      `   IF (${cd.expr}) AND NOT #cnt_${key}_cdprev AND #${info.cvName} > 0 THEN #${info.cvName} := #${info.cvName} - 1; END_IF;`,
      `END_IF;`,
      `#cnt_${key}_sprev := ${sE};`,
      `#cnt_${key}_cuprev := ${cu.expr};`,
      `#cnt_${key}_cdprev := ${cd.expr};`,
      `#${info.qName} := #${info.cvName} > 0;`
    );
  } else if (info.kind === 'CTU') {
    if (s.expr !== 'FALSE' || cd.expr !== 'FALSE') {
      warn(ctx, `Counter ${key}: S preset / CD pin cannot be mapped to CTU and is ignored (approximation).`, true);
    }
    const cuE = cu.expr !== 'FALSE' ? cu.expr : cd.expr;
    lines.push(`#${info.instName}(CU := ${cuE}, R := ${rst.expr}, PV := ${pv}, Q => #${info.qName}, CV => #${info.cvName});`);
  } else {
    if (s.expr !== 'FALSE' || cu.expr !== 'FALSE') {
      warn(ctx, `Counter ${key}: S preset / CU pin cannot be mapped to CTD and is ignored (approximation).`, true);
    }
    const cdE = cd.expr !== 'FALSE' ? cd.expr : cu.expr;
    lines.push(`#${info.instName}(CD := ${cdE}, LD := ${rst.expr}, PV := ${pv}, Q => #${info.qName}, CV => #${info.cvName});`);
  }

  lines.push(`${P} := #${info.qName};`);
  lines.push(...boxOutLines(ctx, el, `#${info.qName}`, [], `#${info.cvName}`));
  return lines;
}

/* ------------------------------------------------------------------ */
/* Analog FBs. EN = rung power; ENO = power out (HYSTERESIS: EN AND Q).*/
/* dt from RUNTIME() (S7-1200/1500), updated every scan even disabled. */
/* ------------------------------------------------------------------ */

function indent(lines: string[]): string[] {
  return lines.map((l) => (l ? `   ${l}` : l));
}

function dtLines(ctx: Ctx, p: string): string[] {
  // RUNTIME(MEM) returns seconds since the previous call with the same
  // MEM tag; MEM must be a dedicated static LReal per analog block.
  // First call / counter overrun returns <= 0 and is ignored (dt = 0).
  declareStatic(ctx, `${p}_rtmem`, `   ${p}_rtmem : LReal; // RUNTIME MEM (internal)`);
  declareStatic(ctx, `${p}_tickinit`, `   ${p}_tickinit : Bool;`);
  const dtL = T(ctx, 'dtL', 'LReal');
  const dtMs = T(ctx, 'dtMs', 'DInt');
  return [
    `${dtL} := RUNTIME(#${p}_rtmem);`,
    `IF #${p}_tickinit AND (${dtL} > 0.0) AND (${dtL} < 60.0) THEN`,
    `   ${dtMs} := LREAL_TO_DINT(${dtL} * 1000.0);`,
    `ELSE`,
    `   ${dtMs} := 0;`,
    `   #${p}_tickinit := TRUE;`,
    `END_IF;`,
  ];
}

function emitAnalog(ctx: Ctx, el: ElementNode, P: string): string[] {
  const par = getAnalogParams(el);
  const p = `an_${ctx.elemSeq}`;
  const aIn = T(ctx, 'a_in', 'Real');
  const aOut = T(ctx, 'a_out', 'Real');
  const lines: string[] = [`// ${el.type}`];
  const errBit = (expr: string): string[] =>
    el.address ? bitWriteStmts(ctx, el.address, expr, el.type) : [];

  switch (el.type) {
    case 'SCALE': {
      declareStatic(ctx, `${p}_last`, `   ${p}_last : Real; // SCALE last good value`);
      declareStatic(ctx, `${p}_has`, `   ${p}_has : Bool;`);
      const lo = par.lo ?? 0;
      const hi = par.hi ?? 100;
      const tmpI = T(ctx, 'tmpI', 'Int');
      const aErr = T(ctx, 'a_err', 'Bool');
      const errCond = par.bipolar
        ? `(${tmpI} > 32511) OR (${tmpI} < -32511)`
        : `(${tmpI} < -4864) OR (${tmpI} > 32511)`;
      lines.push(
        `IF NOT ${P} THEN`,
        ...indent(errBit('FALSE')),
        `ELSE`,
        `   ${tmpI} := ${readIntExpr(ctx, el.in1, 'SCALE')};`,
        `   ${aErr} := ${errCond};`,
        `   ${aOut} := LIMIT(MN := ${fmtReal(Math.min(lo, hi))}, IN := SCALE_X(MIN := ${fmtReal(lo)}, VALUE := NORM_X(MIN := ${par.bipolar ? -27648 : 0}, VALUE := ${tmpI}, MAX := 27648), MAX := ${fmtReal(hi)}), MX := ${fmtReal(Math.max(lo, hi))});`,
        `   IF ${aErr} AND #${p}_has THEN`,
        `      ${aOut} := #${p}_last; // hold last good value on wire-break / overrange`,
        `   ELSIF NOT ${aErr} THEN`,
        `      #${p}_last := ${aOut};`,
        `      #${p}_has := TRUE;`,
        `   END_IF;`,
        ...indent(writeRealStmts(ctx, el.out, aOut, 'SCALE')),
        ...indent(errBit(aErr)),
        `END_IF;`
      );
      break;
    }
    case 'UNSCALE': {
      const lo = par.lo ?? 0;
      const hi = par.hi ?? 100;
      const tmpI = T(ctx, 'tmpI', 'Int');
      const aErr = T(ctx, 'a_err', 'Bool');
      const aFrac = T(ctx, 'a_frac', 'Real');
      lines.push(
        `IF NOT ${P} THEN`,
        ...indent(errBit('FALSE')),
        `ELSE`,
        `   ${aIn} := ${readRealExpr(ctx, el.in1, 'UNSCALE')};`,
        `   ${aErr} := (${aIn} < ${fmtReal(Math.min(lo, hi))}) OR (${aIn} > ${fmtReal(Math.max(lo, hi))});`,
        hi === lo
          ? `   ${aFrac} := 0.0; // LO_LIM = HI_LIM`
          : `   ${aFrac} := LIMIT(MN := 0.0, IN := NORM_X(MIN := ${fmtReal(lo)}, VALUE := ${aIn}, MAX := ${fmtReal(hi)}), MX := 1.0);`,
        `   ${tmpI} := REAL_TO_INT(SCALE_X(MIN := ${par.bipolar ? '-27648.0' : '0.0'}, VALUE := ${aFrac}, MAX := 27648.0));`,
        ...indent(writeIntStmts(ctx, el.out, tmpI, 'UNSCALE')),
        ...indent(errBit(aErr)),
        `END_IF;`
      );
      break;
    }
    case 'LIMIT': {
      const mn = par.mn ?? par.lo ?? 0;
      const mx = par.mx ?? par.hi ?? 100;
      lines.push(
        `IF ${P} THEN`,
        ...indent(writeRealStmts(ctx, el.out,
          `LIMIT(MN := ${fmtReal(Math.min(mn, mx))}, IN := ${readRealExpr(ctx, el.in1, 'LIMIT')}, MX := ${fmtReal(Math.max(mn, mx))})`,
          'LIMIT')),
        `END_IF;`
      );
      break;
    }
    case 'FILTER': {
      declareStatic(ctx, `${p}_value`, `   ${p}_value : Real; // FILTER PT1 state`);
      const tauMs = par.tauMs ?? 1000;
      const dtMs = T(ctx, 'dtMs', 'DInt');
      lines.push(...dtLines(ctx, p));
      lines.push(`IF ${P} THEN`, `   ${aIn} := ${readRealExpr(ctx, el.in1, 'FILTER')};`);
      if (tauMs <= 0) {
        lines.push(`   #${p}_value := ${aIn};`);
      } else {
        lines.push(
          `   IF ${dtMs} > 0 THEN`,
          `      #${p}_value := #${p}_value + (1.0 - EXP(-DINT_TO_REAL(${dtMs}) / ${fmtReal(tauMs)})) * (${aIn} - #${p}_value);`,
          `   END_IF;`
        );
      }
      lines.push(...indent(writeRealStmts(ctx, el.out, `#${p}_value`, 'FILTER')), `END_IF;`);
      break;
    }
    case 'RAMP': {
      declareStatic(ctx, `${p}_value`, `   ${p}_value : Real; // RAMP state`);
      const dtMs = T(ctx, 'dtMs', 'DInt');
      const dtSec = T(ctx, 'dtSec', 'Real');
      lines.push(...dtLines(ctx, p));
      lines.push(
        `${dtSec} := DINT_TO_REAL(${dtMs}) / 1000.0;`,
        `IF ${P} THEN`,
        `   ${aIn} := ${readRealExpr(ctx, el.in1, 'RAMP')};`,
        `   IF ${aIn} > #${p}_value THEN`,
        `      #${p}_value := MIN(IN1 := ${aIn}, IN2 := #${p}_value + ${fmtReal(Math.max(0, par.rateUp ?? 10))} * ${dtSec});`,
        `   ELSIF ${aIn} < #${p}_value THEN`,
        `      #${p}_value := MAX(IN1 := ${aIn}, IN2 := #${p}_value - ${fmtReal(Math.max(0, par.rateDown ?? 10))} * ${dtSec});`,
        `   END_IF;`,
        ...indent(writeRealStmts(ctx, el.out, `#${p}_value`, 'RAMP')),
        `END_IF;`
      );
      break;
    }
    case 'HYSTERESIS': {
      declareStatic(ctx, `${p}_q`, `   ${p}_q : Bool; // HYSTERESIS Q state`);
      const hi = Math.max(par.hi ?? 80, par.lo ?? 20);
      const lo = Math.min(par.hi ?? 80, par.lo ?? 20);
      lines.push(
        `IF ${P} THEN`,
        `   ${aIn} := ${readRealExpr(ctx, el.in1, 'HYSTERESIS')};`,
        `   IF ${aIn} >= ${fmtReal(hi)} THEN #${p}_q := TRUE; ELSIF ${aIn} <= ${fmtReal(lo)} THEN #${p}_q := FALSE; END_IF;`,
        ...indent(errBit(`#${p}_q`))
      );
      if (el.out) {
        lines.push(
          `   IF #${p}_q THEN`,
          ...indent(indent(writeIntStmts(ctx, el.out, '1', 'HYSTERESIS'))),
          `   ELSE`,
          ...indent(indent(writeIntStmts(ctx, el.out, '0', 'HYSTERESIS'))),
          `   END_IF;`
        );
      }
      lines.push(`END_IF;`, `${P} := ${P} AND #${p}_q;`);
      break;
    }
    case 'AVG': {
      const n = Math.max(1, Math.min(1000, Math.trunc(par.samples ?? 10)));
      declareStatic(ctx, `${p}_buf`, `   ${p}_buf : Array[0..${n - 1}] of Real; // AVG ring buffer`);
      declareStatic(ctx, `${p}_cnt`, `   ${p}_cnt : Int;`);
      declareStatic(ctx, `${p}_idx`, `   ${p}_idx : Int;`);
      const tmpI = T(ctx, 'tmpI', 'Int');
      lines.push(
        `IF ${P} THEN`,
        `   ${aIn} := ${readRealExpr(ctx, el.in1, 'AVG')};`,
        `   IF #${p}_cnt < ${n} THEN`,
        `      #${p}_buf[#${p}_cnt] := ${aIn};`,
        `      #${p}_cnt := #${p}_cnt + 1;`,
        `   ELSE`,
        `      #${p}_buf[#${p}_idx] := ${aIn};`,
        `      #${p}_idx := #${p}_idx + 1;`,
        `      IF #${p}_idx >= ${n} THEN #${p}_idx := 0; END_IF;`,
        `   END_IF;`,
        `   ${aOut} := 0.0;`,
        `   FOR ${tmpI} := 0 TO #${p}_cnt - 1 DO`,
        `      ${aOut} := ${aOut} + #${p}_buf[${tmpI}];`,
        `   END_FOR;`,
        `   IF #${p}_cnt > 0 THEN ${aOut} := ${aOut} / INT_TO_REAL(#${p}_cnt); END_IF;`,
        ...indent(writeRealStmts(ctx, el.out, aOut, 'AVG')),
        `END_IF;`
      );
      break;
    }
    case 'TOTALIZER': {
      declareStatic(ctx, `${p}_total`, `   ${p}_total : Real; // TOTALIZER accumulated total`);
      const dtMs = T(ctx, 'dtMs', 'DInt');
      const dtSec = T(ctx, 'dtSec', 'Real');
      const secPerUnit = par.unit === 's' ? 1 : par.unit === 'min' ? 60 : 3600;
      const resetE = par.resetAddr ? bitExpr(ctx, par.resetAddr) : null;
      lines.push(...dtLines(ctx, p));
      lines.push(`${dtSec} := DINT_TO_REAL(${dtMs}) / 1000.0;`);
      if (resetE) {
        lines.push(
          `IF (${resetE}) THEN`,
          `   #${p}_total := 0.0;`,
          ...indent(writeRealStmts(ctx, el.out, '0.0', 'TOTALIZER')),
          `END_IF;`
        );
      }
      lines.push(`IF ${P} THEN`);
      if (resetE) lines.push(`   IF (${resetE}) = FALSE THEN`);
      lines.push(
        `${resetE ? '      ' : '   '}#${p}_total := #${p}_total + ${readRealExpr(ctx, el.in1, 'TOTALIZER')} * ${dtSec} / ${fmtReal(secPerUnit)};`
      );
      if (resetE) lines.push(`   END_IF;`);
      lines.push(...indent(writeRealStmts(ctx, el.out, `#${p}_total`, 'TOTALIZER')), `END_IF;`);
      break;
    }
    case 'PID': {
      declareStatic(ctx, `${p}_value`, `   ${p}_value : Real; // PID last output`);
      declareStatic(ctx, `${p}_integral`, `   ${p}_integral : Real;`);
      declareStatic(ctx, `${p}_prevpv`, `   ${p}_prevpv : Real;`);
      declareStatic(ctx, `${p}_bias`, `   ${p}_bias : Real;`);
      declareStatic(ctx, `${p}_wasmanual`, `   ${p}_wasmanual : Bool;`);
      declareStatic(ctx, `${p}_init`, `   ${p}_init : Bool;`);
      const kp = par.kp ?? 1;
      const tiMs = par.tiMs ?? 0;
      const tdMs = par.tdMs ?? 0;
      const outLo = Math.min(par.lo ?? 0, par.hi ?? 100);
      const outHi = Math.max(par.lo ?? 0, par.hi ?? 100);
      const dtMs = T(ctx, 'dtMs', 'DInt');
      const dtSec = T(ctx, 'dtSec', 'Real');
      const sp = T(ctx, 'pid_sp', 'Real');
      const pv = T(ctx, 'pid_pv', 'Real');
      const err = T(ctx, 'pid_err', 'Real');
      const pTerm = T(ctx, 'pid_p', 'Real');
      const dTerm = T(ctx, 'pid_d', 'Real');
      const iTerm = T(ctx, 'pid_i', 'Real');
      const raw = T(ctx, 'pid_raw', 'Real');
      const tgt = T(ctx, 'pid_tgt', 'Real');
      const prevInt = T(ctx, 'pid_prevint', 'Real');
      const tmpB = T(ctx, 'tmpB', 'Bool');
      const preset = (target: string): string[] =>
        tiMs > 0 && kp !== 0
          ? [`#${p}_integral := ((${target} - ${pTerm} - ${dTerm}) * ${fmtReal(tiMs / 1000)}) / ${fmtReal(kp)};`,
             `#${p}_bias := 0.0;`]
          : [`#${p}_integral := 0.0;`,
             `#${p}_bias := ${target} - ${pTerm} - ${dTerm};`];

      lines.push(...dtLines(ctx, p));
      lines.push(
        `${dtSec} := DINT_TO_REAL(${dtMs}) / 1000.0;`,
        `IF ${P} THEN`,
        `   ${sp} := ${readRealExpr(ctx, el.in1, 'PID SP')};`,
        `   ${pv} := ${readRealExpr(ctx, el.in2, 'PID PV')};`,
        `   IF NOT #${p}_init THEN #${p}_prevpv := ${pv}; #${p}_init := TRUE; END_IF;`,
        `   ${err} := ${sp} - ${pv};`,
        `   ${pTerm} := ${fmtReal(kp)} * ${err};`
      );
      if (tdMs > 0) {
        lines.push(
          `   IF ${dtSec} > 0.0 THEN`,
          `      ${dTerm} := -${fmtReal(kp)} * ${fmtReal(tdMs / 1000)} * ((${pv} - #${p}_prevpv) / ${dtSec});`,
          `   ELSE`,
          `      ${dTerm} := 0.0;`,
          `   END_IF;`
        );
      } else {
        lines.push(`   ${dTerm} := 0.0;`);
      }
      if (par.manual) {
        lines.push(
          `   ${aOut} := LIMIT(MN := ${fmtReal(outLo)}, IN := ${fmtReal(par.manualValue ?? 0)}, MX := ${fmtReal(outHi)});`,
          ...indent(preset(aOut)),
          `   #${p}_wasmanual := TRUE;`
        );
      } else {
        lines.push(
          `   ${tmpB} := #${p}_wasmanual;`,
          `   IF ${tmpB} THEN`,
          `      ${tgt} := LIMIT(MN := ${fmtReal(outLo)}, IN := #${p}_value, MX := ${fmtReal(outHi)});`,
          ...indent(indent(preset(tgt))),
          `      #${p}_wasmanual := FALSE;`,
          `   END_IF;`,
          `   ${prevInt} := #${p}_integral;`
        );
        if (tiMs > 0) {
          lines.push(`   IF NOT ${tmpB} THEN #${p}_integral := #${p}_integral + ${err} * ${dtSec}; END_IF;`);
          lines.push(`   ${iTerm} := ${fmtReal(kp * (1000 / tiMs))} * #${p}_integral;`);
        } else {
          lines.push(`   ${iTerm} := 0.0;`);
        }
        lines.push(
          `   ${raw} := ${pTerm} + ${iTerm} + ${dTerm} + #${p}_bias;`,
          `   ${aOut} := LIMIT(MN := ${fmtReal(outLo)}, IN := ${raw}, MX := ${fmtReal(outHi)});`
        );
        if (tiMs > 0) {
          lines.push(
            `   IF ((${raw} > ${fmtReal(outHi)}) AND (${err} > 0.0)) OR ((${raw} < ${fmtReal(outLo)}) AND (${err} < 0.0)) THEN #${p}_integral := ${prevInt}; END_IF;`
          );
        }
      }
      lines.push(
        `   #${p}_prevpv := ${pv};`,
        `   #${p}_value := ${aOut};`,
        ...indent(writeRealStmts(ctx, el.out, aOut, 'PID')),
        `END_IF;`
      );
      break;
    }
    default:
      break;
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/* Element / series / branch emission                                  */
/* ------------------------------------------------------------------ */

function enGated(P: string, body: string[]): string[] {
  return [`IF ${P} THEN`, ...indent(body), `END_IF;`];
}

function emitElement(ctx: Ctx, el: ElementNode, P: string, fromLeftRail: boolean): string[] {
  ctx.elemSeq += 1;
  const t = el.type;
  const tmpB = () => T(ctx, 'tmpB', 'Bool');

  switch (t) {
    case 'NO': return [`${P} := ${P} AND ${bitExpr(ctx, el.address)};`];
    case 'NC': return [`${P} := ${P} AND NOT (${bitExpr(ctx, el.address)});`];
    case 'NOT': return [`${P} := NOT ${P};`];
    case 'LBL': return [`// Label ${normalizeAddress(el.address) || 'LBL1'} (jump target at start of its network)`];
    case 'P': {
      const s = edgeStorage(ctx, el);
      return [`${tmpB()} := ${P} AND NOT (${s});`, `${s} := ${P};`, `${P} := ${tmpB()};`];
    }
    case 'N': {
      const s = edgeStorage(ctx, el);
      return [`${tmpB()} := (NOT ${P}) AND (${s});`, `${s} := ${P};`, `${P} := ${tmpB()};`];
    }
    case 'POS_BOX':
    case 'NEG_BOX': {
      const s = edgeStorage(ctx, el);
      const cur = bitExpr(ctx, el.address);
      const hit = t === 'POS_BOX' ? `(${cur}) AND NOT (${s})` : `(NOT (${cur})) AND (${s})`;
      return [`${tmpB()} := ${P} AND ${hit};`, `${s} := ${cur};`, `${P} := ${tmpB()};`];
    }
    case 'MID': return bitWriteStmts(ctx, el.address, P, 'MID');
    case 'SAVE':
      ctx.brUsed = true;
      return [`#br := ${P};`];
    case 'COIL': return bitWriteStmts(ctx, el.address, P, 'COIL');
    case 'NCOIL': return bitWriteStmts(ctx, el.address, `NOT ${P}`, 'NCOIL');
    case 'SET': return enGated(P, bitWriteStmts(ctx, el.address, 'TRUE', 'SET'));
    case 'RESET': return enGated(P, bitWriteStmts(ctx, el.address, 'FALSE', 'RESET'));
    case 'POS_COIL':
    case 'NEG_COIL': {
      const s = edgeStorage(ctx, el);
      const pulse = t === 'POS_COIL' ? `${P} AND NOT (${s})` : `(NOT ${P}) AND (${s})`;
      return [
        `${tmpB()} := ${pulse};`,
        `${s} := ${P};`,
        ...bitWriteStmts(ctx, el.address, tmpB(), t),
        `${P} := ${tmpB()};`,
      ];
    }
    case 'SR':
    case 'RS': {
      let state = bitLvalue(ctx, el.address);
      if (!state) {
        warn(ctx, `${t}: output operand "${normalizeAddress(el.address || '') || '(empty)'}" is not a writable bit; a static Bool holds the state.`, true);
        const name = `ff_${ctx.elemSeq}`;
        declareStatic(ctx, name, `   ${name} : Bool; // ${t} state`);
        state = `#${name}`;
      }
      const lines: string[] = [];
      if (t === 'SR') {
        const s = evalPrimaryPin(ctx, el.pinSRow, P, fromLeftRail);
        const r = evalSecondaryPin(ctx, el.pinRRow, el.pin2);
        lines.push(...s.lines, ...r.lines);
        lines.push(`IF (${s.expr}) THEN ${state} := TRUE; END_IF;`);
        lines.push(`IF (${r.expr}) THEN ${state} := FALSE; END_IF;`);
      } else {
        const r = evalPrimaryPin(ctx, el.pinRRow, P, fromLeftRail);
        const s = evalSecondaryPin(ctx, el.pinSRow, el.pin2);
        lines.push(...r.lines, ...s.lines);
        lines.push(`IF (${r.expr}) THEN ${state} := FALSE; END_IF;`);
        lines.push(`IF (${s.expr}) THEN ${state} := TRUE; END_IF;`);
      }
      lines.push(`${P} := ${state};`);
      return lines;
    }
    case 'JMP':
    case 'JMPN': {
      const raw = normalizeAddress(el.address) || 'LBL1';
      const info = ctx.labels.get(raw);
      if (!info || info.networkIndex < 0) {
        warn(ctx, `${t} ${raw}: jump label not found; GOTO skipped.`);
        return [`// ${t} ${raw}: label not found, jump skipped`];
      }
      if (info.networkIndex === ctx.currentNetwork - 1) {
        warn(ctx, `${t} ${raw}: jump to own network is ignored by the simulator; GOTO skipped.`);
        return [`// ${t} ${raw}: self-jump skipped`];
      }
      const backward = info.networkIndex < ctx.currentNetwork - 1;
      warn(ctx, `${t} ${raw}: SCL GOTO jumps immediately, the simulator finishes the current network first${backward ? ' and caps backward jumps at 20 (check for an endless loop)' : ''} (approximation).`);
      const cond = t === 'JMP' ? P : `NOT ${P}`;
      return [`IF ${cond} THEN GOTO ${info.sclName}; END_IF;`];
    }
    case 'S_PULSE': case 'S_PEXT': case 'S_ODT': case 'S_ODTS': case 'S_OFFDT':
    case 'SP_COIL': case 'SE_COIL': case 'SD_COIL': case 'SS_COIL': case 'SF_COIL':
    case 'TON': case 'TOF': case 'TP':
      return emitTimer(ctx, el, P, fromLeftRail);
    case 'S_CU': case 'S_CD': case 'S_CUD':
    case 'SC_COIL': case 'CU_COIL': case 'CD_COIL':
    case 'CTU': case 'CTD':
      return emitCounter(ctx, el, P, fromLeftRail);
    case 'CMP_EQ': case 'CMP_NE': case 'CMP_GT': case 'CMP_LT': case 'CMP_GE': case 'CMP_LE': {
      const op = t === 'CMP_EQ' ? '=' : (CMP_OPS[t] || '='); // SCL equality is '=', not '=='
      const a = readIntExpr(ctx, el.in1, t);
      const b = readIntExpr(ctx, el.in2, t);
      return [`${P} := ${P} AND (${a} ${op} ${b});`];
    }
    case 'MOVE': {
      const inOp = parseOperand(el.in1);
      const outOp = parseOperand(el.out);
      const isReal =
        (inOp.kind === 'literal' && inOp.isFloat) ||
        Boolean(slotOf(ctx, inOp)?.real) ||
        Boolean(slotOf(ctx, outOp)?.real);
      return enGated(P, isReal
        ? writeRealStmts(ctx, el.out, readRealExpr(ctx, el.in1, 'MOVE'), 'MOVE')
        : writeIntStmts(ctx, el.out, readIntExpr(ctx, el.in1, 'MOVE'), 'MOVE'));
    }
    case 'INV_I':
      return enGated(P, writeIntStmts(ctx, el.out,
        `WORD_TO_INT(INT_TO_WORD(${readIntExpr(ctx, el.in1, t)}) XOR W#16#FFFF)`, t));
    case 'NEG_I':
      return enGated(P, writeIntStmts(ctx, el.out,
        `-(${readIntExpr(ctx, el.in1, t)})`, t));
    case 'BCD_I': {
      warn(ctx, 'BCD_I mapped to BCD16_TO_INT: sign nibble / 4-digit BCD values differ from the simulator (approximation); invalid BCD nibbles give 0.', true);
      const tmpW = T(ctx, 'tmpW', 'Word');
      const nibble = (shift: number) =>
        shift === 0
          ? `WORD_TO_INT(${tmpW} AND W#16#000F) > 9`
          : `WORD_TO_INT(SHR(IN := ${tmpW}, N := ${shift}) AND W#16#000F) > 9`;
      return enGated(P, [
        `${tmpW} := INT_TO_WORD(${readIntExpr(ctx, el.in1, t)});`,
        `IF (${nibble(12)}) OR (${nibble(8)}) OR (${nibble(4)}) OR (${nibble(0)}) THEN`,
        ...indent(writeIntStmts(ctx, el.out, '0', t)),
        `ELSE`,
        ...indent(writeIntStmts(ctx, el.out, `BCD16_TO_INT(${tmpW})`, t)),
        `END_IF;`,
      ]);
    }
    case 'I_BCD': {
      warn(ctx, 'I_BCD mapped to INT_TO_BCD16: values outside -999..999 are clamped (simulator encodes 4 digits) (approximation).', true);
      const tmpI = T(ctx, 'tmpI', 'Int');
      return enGated(P, [
        `${tmpI} := ${readIntExpr(ctx, el.in1, t)};`,
        `IF ${tmpI} > 999 THEN ${tmpI} := 999; ELSIF ${tmpI} < -999 THEN ${tmpI} := -999; END_IF;`,
        ...writeIntStmts(ctx, el.out, `WORD_TO_INT(INT_TO_BCD16(${tmpI}))`, t),
      ]);
    }
    case 'ADD_I': case 'SUB_I': case 'MUL_I': case 'DIV_I': {
      const a = readIntExpr(ctx, el.in1, t);
      const b = readIntExpr(ctx, el.in2, t);
      if (t !== 'DIV_I') {
        const op = t === 'ADD_I' ? '+' : t === 'SUB_I' ? '-' : '*';
        return enGated(P, writeIntStmts(ctx, el.out, `(${a}) ${op} (${b})`, t));
      }
      const tmpI = T(ctx, 'tmpI', 'Int');
      const tmpI2 = T(ctx, 'tmpI2', 'Int');
      return enGated(P, [
        `${tmpI} := ${a};`,
        `${tmpI2} := ${b};`,
        `IF ${tmpI2} = 0 THEN`,
        ...indent(writeIntStmts(ctx, el.out, '0', t)),
        `ELSIF (${tmpI} = -32768) AND (${tmpI2} = -1) THEN`,
        ...indent(writeIntStmts(ctx, el.out, '-32768', t)),
        `ELSE`,
        ...indent(writeIntStmts(ctx, el.out, `${tmpI} / ${tmpI2}`, t)),
        `END_IF;`,
      ]);
    }
    case 'ADD_R': case 'SUB_R': case 'MUL_R': case 'DIV_R': {
      const a = readRealExpr(ctx, el.in1, t);
      const b = readRealExpr(ctx, el.in2, t);
      if (t !== 'DIV_R') {
        const op = t === 'ADD_R' ? '+' : t === 'SUB_R' ? '-' : '*';
        return enGated(P, writeRealStmts(ctx, el.out, `(${a}) ${op} (${b})`, t));
      }
      const tmpR = T(ctx, 'tmpR', 'Real');
      const tmpR2 = T(ctx, 'tmpR2', 'Real');
      return enGated(P, [
        `${tmpR} := ${a};`,
        `${tmpR2} := ${b};`,
        `IF ${tmpR2} = 0.0 THEN`,
        ...indent(writeRealStmts(ctx, el.out, '0.0', t)),
        `ELSE`,
        ...indent(writeRealStmts(ctx, el.out, `${tmpR} / ${tmpR2}`, t)),
        `END_IF;`,
      ]);
    }
    case 'WAND_W': case 'WOR_W': case 'WXOR_W': {
      const op = t === 'WAND_W' ? 'AND' : t === 'WOR_W' ? 'OR' : 'XOR';
      const a = readIntExpr(ctx, el.in1, t);
      const b = readIntExpr(ctx, el.in2, t);
      return enGated(P, writeIntStmts(ctx, el.out,
        `WORD_TO_INT(INT_TO_WORD(${a}) ${op} INT_TO_WORD(${b}))`, t));
    }
    case 'SHL_W': case 'SHR_W': {
      const fn = t === 'SHL_W' ? 'SHL' : 'SHR';
      const tmpI = T(ctx, 'tmpI', 'Int');
      return enGated(P, [
        `${tmpI} := ${readIntExpr(ctx, el.in2, t)};`,
        `IF (${tmpI} < 0) OR (${tmpI} >= 16) THEN`,
        ...indent(writeIntStmts(ctx, el.out, '0', t)),
        `ELSE`,
        ...indent(writeIntStmts(ctx, el.out,
          `WORD_TO_INT(${fn}(IN := INT_TO_WORD(${readIntExpr(ctx, el.in1, t)}), N := ${tmpI}))`, t)),
        `END_IF;`,
      ]);
    }
    case 'SCALE': case 'UNSCALE': case 'LIMIT': case 'FILTER': case 'RAMP':
    case 'HYSTERESIS': case 'PID': case 'AVG': case 'TOTALIZER':
      return emitAnalog(ctx, el, P);
    default: {
      warn(ctx, `Element type ${t} is not supported by the SCL export; element skipped.`);
      return [`// ${t}: not supported, skipped`];
    }
  }
}

function branchHasNodes(branch: BranchNode): boolean {
  if (branch.closed === false) return (branch.branches[0] ?? []).length > 0;
  return branch.branches.some((leg) => leg.length > 0);
}

function emitBranch(ctx: Ctx, branch: BranchNode, P: string, atRail: boolean): string[] {
  if (branch.closed === false) {
    const mainLeg = branch.branches[0] ?? [];
    if (branch.branches.slice(1).some((leg) => leg.length > 0)) {
      warn(ctx, 'Unclosed branch: secondary leg(s) are not connected and were ignored (same as in the simulator).');
    }
    if (mainLeg.length === 0) return [`${P} := FALSE; // unclosed branch, empty main leg`];
    return emitSeries(ctx, mainLeg, P, atRail);
  }
  const legs = branch.branches.filter((leg) => leg.length > 0);
  if (legs.length === 0) return [`${P} := FALSE; // empty branch`];
  if (legs.length === 1) return emitSeries(ctx, legs[0], P, atRail);
  const lines: string[] = [];
  const legTemps: string[] = [];
  for (const leg of legs) {
    const temp = newTemp(ctx, 'leg');
    legTemps.push(`#${temp}`);
    lines.push(`#${temp} := ${P};`);
    lines.push(...emitSeries(ctx, leg, `#${temp}`, atRail));
  }
  lines.push(`${P} := ${legTemps.join(' OR ')};`);
  return lines;
}

function emitSeries(ctx: Ctx, nodes: LadderNode[], P: string, fromLeftRail: boolean): string[] {
  const lines: string[] = [];
  let atRail = fromLeftRail;
  for (const node of nodes) {
    if (node.kind === 'ELEMENT') {
      lines.push(...emitElement(ctx, node, P, atRail));
      atRail = false;
    } else {
      lines.push(...emitBranch(ctx, node, P, atRail));
      if (branchHasNodes(node)) atRail = false;
    }
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/* Assembly                                                            */
/* ------------------------------------------------------------------ */

function extractNetworks(project: AwlExportProject): Network[] {
  if ('snapshot' in project && project.snapshot && Array.isArray(project.snapshot.networks)) {
    return project.snapshot.networks;
  }
  if ('networks' in project && Array.isArray(project.networks)) {
    return project.networks;
  }
  return [];
}

function wrapComment(text: string, prefix = '//   '): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = prefix;
  for (const word of words) {
    if (cur.length + word.length + 1 > 104 && cur.trim() !== '//') {
      lines.push(cur.trimEnd());
      cur = `${prefix}   ${word} `;
    } else {
      cur += `${word} `;
    }
  }
  if (cur.trim() !== '//') lines.push(cur.trimEnd());
  return lines.length > 0 ? lines : [`${prefix}${text}`];
}

export function generateTiaSclExport(project: AwlExportProject): SclExportResult {
  const networks = extractNetworks(project);
  const ctx: Ctx = {
    networks,
    warnings: [],
    warnKeys: new Set(),
    currentNetwork: 1,
    statics: [],
    staticNames: new Set(),
    temps: new Map(),
    tempSeq: 0,
    elemSeq: 0,
    slots: new Map(),
    remaps: [],
    timers: new Map(),
    counters: new Map(),
    labels: new Map(),
    jumpTargets: new Set(),
    brUsed: false,
    mBitBytes: new Set(),
    iBitBytes: new Set(),
    qBitBytes: new Set(),
    iwUsed: new Map(),
    qwUsed: new Map(),
  };

  // Pre-scan.
  const moves: MoveRef[] = [];
  networks.forEach((net, idx) => walkNodes(ctx, net.nodes, idx + 1, false, moves));

  // MOVE type propagation: REAL if either side is a REAL slot / float literal.
  let changed = true;
  while (changed) {
    changed = false;
    for (const move of moves) {
      const inOp = parseOperand(move.in1);
      const outOp = parseOperand(move.out);
      const isReal =
        (inOp.kind === 'literal' && inOp.isFloat) ||
        Boolean(slotOf(ctx, inOp)?.real) ||
        Boolean(slotOf(ctx, outOp)?.real);
      if (!isReal) continue;
      for (const raw of [move.in1, move.out]) {
        const slot = getSlot(ctx, parseOperand(raw), move.network);
        if (slot && !slot.real) { slot.real = true; changed = true; }
      }
      markOperand(ctx, move.in1, 'real', move.network);
      markOperand(ctx, move.out, 'real', move.network);
    }
  }
  for (const move of moves) {
    const inOp = parseOperand(move.in1);
    const outOp = parseOperand(move.out);
    const isReal =
      (inOp.kind === 'literal' && inOp.isFloat) ||
      Boolean(slotOf(ctx, inOp)?.real) ||
      Boolean(slotOf(ctx, outOp)?.real);
    if (!isReal) {
      markOperand(ctx, move.in1, 'int', move.network);
      markOperand(ctx, move.out, 'int', move.network);
    }
  }

  resolveSlots(ctx);
  declareTimerCounterStatics(ctx);

  // Jump labels that only exist as a network title (simulator behaviour).
  for (const raw of ctx.jumpTargets) {
    if (ctx.labels.has(raw)) continue;
    const idx = networks.findIndex((net) => {
      const title = (net.title || '').trim().toUpperCase();
      return title === raw || title.startsWith(`${raw} `) || title.startsWith(`${raw}:`);
    });
    if (idx >= 0) {
      ctx.labels.set(raw, { raw, sclName: sclLabelName(raw), networkIndex: idx, definitions: 0 });
    }
  }
  const usedLabelNames = new Set<string>();
  for (const info of ctx.labels.values()) {
    if (info.definitions > 1) {
      ctx.currentNetwork = info.networkIndex + 1;
      warn(ctx, `Duplicate jump label ${info.raw} (${info.definitions} definitions); jumps go to the first definition in network ${info.networkIndex + 1}.`, true);
    }
    let name = info.sclName;
    let suffix = 2;
    while (usedLabelNames.has(name)) {
      name = `${info.sclName}_${suffix}`;
      suffix += 1;
    }
    info.sclName = name;
    usedLabelNames.add(name);
  }

  // Emit network bodies (collects statics/temps/warnings on the way).
  declareTemp(ctx, 'pwr', 'Bool');
  const bodyLines: string[] = [];
  networks.forEach((net, idx) => {
    ctx.currentNetwork = idx + 1;
    const title = sanitizeAscii(net.title || '').replace(/"/g, "'");
    bodyLines.push(`// Network ${idx + 1}: ${title && /[A-Za-z0-9]/.test(title) ? title.slice(0, 80) : `Network ${idx + 1}`}`);
    const comment = sanitizeAscii(net.comment || '');
    if (comment && /[A-Za-z0-9]/.test(comment)) bodyLines.push(`// ${comment.slice(0, 100)}`);
    for (const info of ctx.labels.values()) {
      if (info.networkIndex === idx) bodyLines.push(`${info.sclName}: #pwr := TRUE;`);
    }
    if (net.nodes.length === 0) {
      bodyLines.push('// (empty network)');
    } else {
      bodyLines.push('#pwr := TRUE;');
      bodyLines.push(...emitSeries(ctx, net.nodes, '#pwr', true));
    }
    bodyLines.push('');
  });
  if (networks.length === 0) bodyLines.push('// (empty project: no networks)', '');
  while (bodyLines.length > 0 && bodyLines[bodyLines.length - 1] === '') bodyLines.pop();

  if (ctx.brUsed) declareStatic(ctx, 'br', '   br : Bool; // SAVE / BR status bit');

  const unsupported = [...ctx.warnings].sort(
    (a, b) => a.network - b.network || a.message.localeCompare(b.message)
  );
  const stlNetworks = [...new Set(unsupported.map((w) => w.network).filter((n) => n >= 1))]
    .sort((a, b) => a - b);

  // Header comment.
  const projectName = sanitizeAscii(project.name || '') || 'simatic-lad-project';
  const header: string[] = [
    '// ============================================================',
    '// TIA Portal SCL external source generated by SIMATIC LAD Studio Mobile',
    `// Project: ${projectName.slice(0, 80)}`,
    '// Import steps:',
    '//   1. Open the PLC in TIA Portal (S7-1200 / S7-1500).',
    '//   2. PLC > External source files > Add new external file > select this .scl file.',
    '//   3. Right-click the file > Generate blocks from source.',
    '//   4. Compile and download.',
    '// WARNING: Generate blocks from source overwrites the existing "Main" OB',
    '//   and creates FB "LAD_Program" + instance DB "LAD_Program_DB". Back up first.',
    '// CPUs: S7-1200 / S7-1500 (SCL). For S7-300/400 use the STL/AWL export instead.',
    '// Address mapping: PIWn -> %IWn, PQWn -> %QWn, In.n -> %In.n, Qn.n -> %Qn.n,',
    '//   Mn.n -> %Mn.n, MWn -> %MWn, MDn -> %MDn (WORD/DWORD conversions inserted).',
    '// REAL slots remapped to non-overlapping %MD addresses:',
    ...(ctx.remaps.length > 0 ? ctx.remaps.map((r) => `//   ${r}`) : ['//   (none)']),
    '// Notes: S5 timers mapped to IEC instances (SD->TON, SS->TONR with latch,',
    '//   SF->TOF, SP/SE->TP); S5 counters emulated with static CV logic (Q = CV > 0);',
    '//   IEC box OUT operand receives Q (bit) or ET/CV (word) when connected;',
    '//   analog FB state and edge memory are FB statics; dt comes from RUNTIME().',
    `// Warnings / approximations (${unsupported.length}):`,
  ];
  if (unsupported.length === 0) {
    header.push('//   (none)');
  } else {
    for (const w of unsupported.slice(0, 100)) {
      header.push(...wrapComment(`[Network ${w.network}] ${w.message}`));
    }
    if (unsupported.length > 100) {
      header.push(`//   ... and ${unsupported.length - 100} more (see export result).`);
    }
  }
  header.push('// ============================================================');

  const fbLines: string[] = [
    'FUNCTION_BLOCK "LAD_Program"',
    "{ S7_Optimized_Access := 'TRUE' }",
    'VERSION : 0.1',
  ];
  if (ctx.statics.length > 0) {
    fbLines.push('VAR', ...ctx.statics, 'END_VAR');
  }
  fbLines.push(
    'VAR_TEMP',
    ...[...ctx.temps.entries()].map(([name, type]) => `   ${name} : ${type};`),
    'END_VAR',
    'BEGIN',
    ...bodyLines,
    'END_FUNCTION_BLOCK'
  );

  const dbLines: string[] = [
    'DATA_BLOCK "LAD_Program_DB"',
    "{ S7_Optimized_Access := 'TRUE' }",
    'VERSION : 0.1',
    '"LAD_Program"',
    'BEGIN',
    'END_DATA_BLOCK',
  ];

  const obLines: string[] = [
    'ORGANIZATION_BLOCK "Main"',
    "{ S7_Optimized_Access := 'TRUE' }",
    'VERSION : 0.1',
    'BEGIN',
    '   "LAD_Program_DB"();',
    'END_ORGANIZATION_BLOCK',
  ];

  const rawContent = [...header, '', ...fbLines, '', ...dbLines, '', ...obLines].join(CRLF) + CRLF;
  const content = rawContent
    .replace(/\r\n|\r|\n/g, CRLF)
    .replace(/[^\r\n\x20-\x7E]/g, ' ');

  return {
    content,
    filename: sanitizeSclFilename(project.name),
    unsupported,
    stlNetworks,
  };
}
