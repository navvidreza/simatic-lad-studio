import {
  BranchNode,
  ElementNode,
  ElementType,
  LadderNode,
  Network,
  Pin2Config,
  SavedProjectRecord,
} from '../types/plc';
import {
  CMP_OPS,
  IEC_COUNTER_TYPES,
  IEC_TIMER_TYPES,
  extractProgramBitAddresses,
  formatMsToS5T,
  getAnalogParams,
  getTimerPresetMs,
  normalizeAddress,
  parseBitAddress,
} from './plcEngine';

/**
 * Input shape accepted by the SIMATIC Manager OB1 (.awl) exporter.
 * Accepts either a full SavedProjectRecord or a lightweight project descriptor.
 */
export type AwlExportProject =
  | SavedProjectRecord
  | {
      name: string;
      networks: Network[];
      symbols?: Record<string, string>;
    };

export interface AwlExportResult {
  /** Pure ASCII AWL external source text using CRLF (\r\n) line endings. */
  content: string;
  /** Sanitized ASCII filename ending with -OB1.awl. */
  filename: string;
  /** Sorted, deduplicated 1-based network numbers that may remain STL in SIMATIC Manager. */
  stlNetworks: number[];
}

/**
 * Internal mutable state shared across networks during a single OB1 export.
 * Structured so Stage 2 can append IEC instance DATA_BLOCK declarations before OB1
 * and allocate unique jump/EN-ENO labels cleanly.
 */
export interface AwlExportContext {
  /** Pre-OB1 DATA_BLOCK declarations (populated by Stage 2 IEC timers/counters). */
  instanceDbBlocks: string[];
  /** Next available IEC instance DB number (Stage 2 starts at 101). */
  nextInstanceDb: number;
  /** Next internal label sequence for EN/ENO jumps (_001, _002, ... in Stage 2). */
  nextInternalLabel: number;
  /** Consistent map from normalized app jump labels to valid <=4-char AWL labels. */
  labelMap: Map<string, string>;
  /** Set of already-assigned AWL labels to prevent collisions. */
  usedLabels: Set<string>;
  /** Next numeric suffix when synthesizing L001..L999 jump labels. */
  nextUserLabelSeq: number;
  /** Canonical M-bit addresses already used in the project (e.g. "M0.0"). */
  usedMBits: Set<string>;
  /** Set of 1-based network numbers flagged as potentially remaining STL. */
  stlNetworkSet: Set<number>;
  /** Current 1-based network number being emitted. */
  currentNetworkNumber: number;
  /** Next free local temp bit index within the current network (0 -> L 0.0, 1 -> L 0.1, ...). */
  nextTempBitIndex: number;
}

const CRLF = '\r\n';

const RESERVED_AWL_LABELS = new Set<string>([
  'A',
  'AN',
  'O',
  'ON',
  'X',
  'XN',
  'NOT',
  'SET',
  'CLR',
  'SAVE',
  'NOP',
  'FP',
  'FN',
  'S',
  'R',
  'L',
  'T',
  'SD',
  'SE',
  'SP',
  'SS',
  'SF',
  'CU',
  'CD',
  'JC',
  'JCN',
  'JU',
  'JL',
  'JNB',
  'JB',
  'BE',
  'BEC',
  'BEU',
  'BLD',
  'CALL',
  'AW',
  'OW',
  'XOW',
  'SLW',
  'SRW',
  'INVI',
  'NEGI',
  'BTI',
  'ITB',
  'OB',
  'FB',
  'FC',
  'DB',
  'SFB',
  'SFC',
  'BR',
  'OV',
  'OS',
  'TRUE',
  'FALS',
]);

const STAGE1_SIMPLE_PARALLEL_COILS = new Set<ElementType>(['COIL', 'SET', 'RESET']);

const OUTPUT_OR_BOX_TYPES = new Set<ElementType>([
  'COIL',
  'NCOIL',
  'SET',
  'RESET',
  'POS_COIL',
  'NEG_COIL',
  'SAVE',
  'SR',
  'RS',
  'S_PULSE',
  'S_PEXT',
  'S_ODT',
  'S_ODTS',
  'S_OFFDT',
  'SP_COIL',
  'SE_COIL',
  'SD_COIL',
  'SS_COIL',
  'SF_COIL',
  'TON',
  'TOF',
  'TP',
  'S_CU',
  'S_CD',
  'S_CUD',
  'SC_COIL',
  'CU_COIL',
  'CD_COIL',
  'CTU',
  'CTD',
  'INV_I',
  'NEG_I',
  'BCD_I',
  'I_BCD',
  'ADD_I',
  'SUB_I',
  'MUL_I',
  'DIV_I',
  'ADD_R',
  'SUB_R',
  'MUL_R',
  'DIV_R',
  'MOVE',
  'WAND_W',
  'WOR_W',
  'WXOR_W',
  'SHL_W',
  'SHR_W',
  'SCALE',
  'UNSCALE',
  'LIMIT',
  'FILTER',
  'RAMP',
  'HYSTERESIS',
  'PID',
  'AVG',
  'TOTALIZER',
  'JMP',
  'JMPN',
]);

function normalizeDigitsToAscii(text: string): string {
  return text
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

/**
 * Strips non-ASCII characters while mapping common Unicode punctuation cleanly to ASCII.
 */
export function sanitizeAscii(text: string): string {
  return normalizeDigitsToAscii(String(text || ''))
    .replace(/[→⇒]/g, '->')
    .replace(/[←⇐]/g, '<-')
    .replace(/[–—]/g, '-')
    .replace(/[·•]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/×/g, 'x')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Sanitizes a network title to English ASCII, max 64 chars.
 * Falls back to "Network n" if the original title had no ASCII letters (e.g. Persian-only).
 */
export function sanitizeAwlTitle(rawTitle: string | undefined, networkNumber: number): string {
  const cleaned = sanitizeAscii(rawTitle || '').replace(/"/g, "'").trim();
  if (!cleaned || !/[A-Za-z]/.test(cleaned)) {
    return `Network ${networkNumber}`;
  }
  return cleaned.slice(0, 64).trimEnd();
}

/**
 * Sanitizes a project name into an ASCII filename ending in -OB1.awl.
 */
export function sanitizeAwlFilename(projectName: string): string {
  const ascii = sanitizeAscii(projectName || '');
  const slug = ascii
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 48);
  return `${slug || 'simatic-lad-project'}-OB1.awl`;
}

/**
 * Formats a PLC address in SIMATIC Manager AWL spaced syntax:
 * I0.0 -> I 0.0, Q0.0 -> Q 0.0, M0.0 -> M 0.0, L0.0 -> L 0.0,
 * T1 -> T 1, C1 -> C 1, MW10 -> MW 10, IW0 -> IW 0, PIW0 -> PIW 0, etc.
 */
export function formatAwlAddress(raw: string | undefined, fallback = 'M 0.0'): string {
  const compact = sanitizeAscii(normalizeAddress(raw || '')).replace(/\s+/g, '');
  if (!compact) return fallback;

  if (compact === 'BR') return 'BR';

  // Bit addresses: I0.0, Q0.0, M0.0, L0.0
  const bitMatch = /^([IQML])(\d+)\.([0-7])$/.exec(compact);
  if (bitMatch) {
    return `${bitMatch[1]} ${parseInt(bitMatch[2], 10)}.${bitMatch[3]}`;
  }

  // Timer / Counter: T1, C1
  const tcMatch = /^([TC])(\d+)$/.exec(compact);
  if (tcMatch) {
    return `${tcMatch[1]} ${parseInt(tcMatch[2], 10)}`;
  }

  // Peripheral / Analog Word / Byte / DWord: PIW0, PQW0, AIW0 -> PIW 0
  const periphMatch = /^(PIW|PQW|PID|PQD|PIB|PQB|AIW|AQW)(\d+)$/.exec(compact);
  if (periphMatch) {
    const area =
      periphMatch[1] === 'AIW'
        ? 'PIW'
        : periphMatch[1] === 'AQW'
          ? 'PQW'
          : periphMatch[1];
    return `${area} ${parseInt(periphMatch[2], 10)}`;
  }

  // Byte / Word / DWord: MW10, IW0, QW0, MD10, MB0, LW0, etc.
  const wordMatch = /^([IQML])([BWD])(\d+)$/.exec(compact);
  if (wordMatch) {
    return `${wordMatch[1]}${wordMatch[2]} ${parseInt(wordMatch[3], 10)}`;
  }

  // Data block reference: DB101 -> DB 101
  const dbMatch = /^DB(\d+)$/.exec(compact);
  if (dbMatch) {
    return `DB ${parseInt(dbMatch[1], 10)}`;
  }

  return compact;
}

function flagCurrentNetworkStl(ctx: AwlExportContext): void {
  ctx.stlNetworkSet.add(ctx.currentNetworkNumber);
}

function collectUsedMBits(networks: Network[]): Set<string> {
  const used = new Set<string>();
  const addIfMBit = (raw?: string) => {
    if (!raw) return;
    const parsed = parseBitAddress(raw);
    if (parsed && parsed.kind === 'M') {
      used.add(parsed.canonical);
    }
  };

  for (const addr of extractProgramBitAddresses(networks)) {
    addIfMBit(addr);
  }

  const walkNodes = (nodes: LadderNode[]) => {
    for (const node of nodes) {
      if (node.kind === 'ELEMENT') {
        addIfMBit(node.address);
        addIfMBit(node.edgeBit);
        addIfMBit(node.pin2?.address);
        addIfMBit(node.pinS?.address);
        addIfMBit(node.pinCD?.address);
        if (node.pinInRow) walkNodes(node.pinInRow);
        if (node.pinSRow) walkNodes(node.pinSRow);
        if (node.pinRRow) walkNodes(node.pinRRow);
        if (node.pinCDRow) walkNodes(node.pinCDRow);
      } else {
        for (const leg of node.branches) {
          walkNodes(leg);
        }
      }
    }
  };

  for (const net of networks) {
    walkNodes(net.nodes);
  }

  return used;
}

/**
 * Resolves a persistent M-bit for edge instructions (P, N, POS_COIL, NEG_COIL, POS_BOX, NEG_BOX).
 * Uses element.edgeBit when it is a valid M bit; otherwise allocates a free M bit from M100.0..M255.7.
 * Flags the current network in stlNetworks only when allocation is unsafe (invalid non-M edgeBit or pool exhausted).
 */
function resolveEdgeBit(el: ElementNode, ctx: AwlExportContext): string {
  const raw = (el.edgeBit || '').trim();
  if (raw) {
    const parsed = parseBitAddress(raw);
    if (parsed && parsed.kind === 'M') {
      ctx.usedMBits.add(parsed.canonical);
      return `${parsed.kind} ${parsed.byte}.${parsed.bit}`;
    }
    // Non-M edgeBit cannot safely hold persistent edge state in S7 without reallocation
    flagCurrentNetworkStl(ctx);
  }

  for (let byte = 100; byte <= 255; byte++) {
    for (let bit = 0; bit <= 7; bit++) {
      const canonical = `M${byte}.${bit}`;
      if (!ctx.usedMBits.has(canonical)) {
        ctx.usedMBits.add(canonical);
        return `M ${byte}.${bit}`;
      }
    }
  }

  for (let byte = 10; byte < 100; byte++) {
    for (let bit = 0; bit <= 7; bit++) {
      const canonical = `M${byte}.${bit}`;
      if (!ctx.usedMBits.has(canonical)) {
        ctx.usedMBits.add(canonical);
        return `M ${byte}.${bit}`;
      }
    }
  }

  flagCurrentNetworkStl(ctx);
  return 'M 255.7';
}

/**
 * Maps an application jump label to a consistent valid STEP 7 AWL label
 * (max 4 ASCII alphanumeric chars, letter first, e.g. LBL1 -> L001).
 */
export function resolveAwlLabel(rawLabel: string | undefined, ctx: AwlExportContext): string {
  const key = normalizeAddress(rawLabel || '') || 'LBL1';
  const existing = ctx.labelMap.get(key);
  if (existing) return existing;

  const cleaned = sanitizeAscii(key)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  const register = (candidate: string): string => {
    ctx.labelMap.set(key, candidate);
    ctx.usedLabels.add(candidate);
    return candidate;
  };

  // Canonical pattern: LBL1 -> L001, LBL12 -> L012
  const lblNum = /^LBL(\d+)$/.exec(cleaned);
  if (lblNum) {
    const num = parseInt(lblNum[1], 10);
    if (Number.isFinite(num) && num >= 0 && num <= 999) {
      const candidate = `L${String(num).padStart(3, '0')}`;
      if (!ctx.usedLabels.has(candidate) && !RESERVED_AWL_LABELS.has(candidate)) {
        return register(candidate);
      }
    }
  }

  // Keep already-valid 1..4 char letter-first label if unused and non-reserved
  if (
    /^[A-Z][A-Z0-9]{0,3}$/.test(cleaned) &&
    !ctx.usedLabels.has(cleaned) &&
    !RESERVED_AWL_LABELS.has(cleaned)
  ) {
    return register(cleaned);
  }

  // Synthesize next unique L001..L999 label
  while (ctx.nextUserLabelSeq <= 999) {
    const candidate = `L${String(ctx.nextUserLabelSeq).padStart(3, '0')}`;
    ctx.nextUserLabelSeq += 1;
    if (!ctx.usedLabels.has(candidate) && !RESERVED_AWL_LABELS.has(candidate)) {
      return register(candidate);
    }
  }

  // Fallback beyond 999 labels (J001..J999)
  for (let i = 1; i <= 999; i++) {
    const candidate = `J${String(i).padStart(3, '0')}`;
    if (!ctx.usedLabels.has(candidate) && !RESERVED_AWL_LABELS.has(candidate)) {
      return register(candidate);
    }
  }

  return register('L999');
}

function isSimpleBitContact(node: LadderNode): node is ElementNode {
  return node.kind === 'ELEMENT' && (node.type === 'NO' || node.type === 'NC');
}

function containsOutputOrBox(nodes: LadderNode[]): boolean {
  for (const node of nodes) {
    if (node.kind === 'ELEMENT') {
      if (OUTPUT_OR_BOX_TYPES.has(node.type)) return true;
    } else {
      for (const leg of node.branches) {
        if (containsOutputOrBox(leg)) return true;
      }
    }
  }
  return false;
}

/**
 * Emits a pin row (or legacy Pin2Config fallback) for multi-pin boxes such as SR/RS.
 * Returns { hasLogic, lines } so callers can emit NOP 0; and skip the S/R instruction when empty.
 */
function emitPinLogic(
  row: LadderNode[] | undefined,
  legacyPin: Pin2Config | undefined,
  allowPrecedingRungLogic: boolean,
  hasPrecedingRungLogic: boolean,
  ctx: AwlExportContext,
  depth: number
): { hasLogic: boolean; lines: string[] } {
  if (row !== undefined) {
    if (row.length > 0) {
      const lines = emitSeries(row, ctx, depth, false);
      return { hasLogic: lines.length > 0, lines };
    }
    if (allowPrecedingRungLogic && hasPrecedingRungLogic) {
      // Preceding main-rung logic already established RLO for this primary pin
      return { hasLogic: true, lines: [] };
    }
    return { hasLogic: false, lines: [] };
  }

  if (legacyPin?.address) {
    const op = legacyPin.contactType === 'NC' ? 'AN' : 'A';
    return {
      hasLogic: true,
      lines: [`${op} ${formatAwlAddress(legacyPin.address)};`],
    };
  }

  if (allowPrecedingRungLogic && hasPrecedingRungLogic) {
    return { hasLogic: true, lines: [] };
  }

  return { hasLogic: false, lines: [] };
}

const S5_TIMER_OPCODE: Record<string, string> = {
  S_PULSE: 'SP',
  SP_COIL: 'SP',
  S_PEXT: 'SE',
  SE_COIL: 'SE',
  S_ODT: 'SD',
  SD_COIL: 'SD',
  S_ODTS: 'SS',
  SS_COIL: 'SS',
  S_OFFDT: 'SF',
  SF_COIL: 'SF',
};

const IEC_SFB_NUMBER: Record<string, number> = {
  CTU: 0,
  CTD: 1,
  TP: 3,
  TON: 4,
  TOF: 5,
};

const IEC_BOX_SET = new Set<ElementType>([...IEC_TIMER_TYPES, ...IEC_COUNTER_TYPES]);

function allocateInternalLabel(ctx: AwlExportContext): string {
  while (ctx.nextInternalLabel <= 999) {
    const candidate = `_${String(ctx.nextInternalLabel).padStart(3, '0')}`;
    ctx.nextInternalLabel += 1;
    if (!ctx.usedLabels.has(candidate)) {
      ctx.usedLabels.add(candidate);
      return candidate;
    }
  }
  const fallback = `_${ctx.nextInternalLabel++}`;
  ctx.usedLabels.add(fallback);
  return fallback;
}

/**
 * Reserves an instance DB starting at DB 101 and declares its DATA_BLOCK block
 * before ORGANIZATION_BLOCK OB 1 in the generated .awl source.
 */
function allocateIecInstanceDb(sfbNumber: number, ctx: AwlExportContext): number {
  const dbNum = ctx.nextInstanceDb;
  ctx.nextInstanceDb += 1;
  ctx.instanceDbBlocks.push(
    [`DATA_BLOCK DB ${dbNum}`, `SFB ${sfbNumber}`, 'BEGIN', 'END_DATA_BLOCK'].join(CRLF)
  );
  return dbNum;
}

/**
 * Allocates the next unused local temp bit in the current network (L 0.0, L 0.1, L 0.2, ...).
 * Prevents collisions between input-logic temps (IN/CU/CD/R/LD) and unconnected Q temps.
 */
function allocateNetworkTempBit(ctx: AwlExportContext): string {
  const idx = ctx.nextTempBitIndex;
  ctx.nextTempBitIndex += 1;
  const byte = Math.floor(idx / 8);
  const bit = idx % 8;
  return `L ${byte}.${bit}`;
}

/**
 * Builds an IEC SFB CALL statement, guaranteeing that no parameter assignment
 * is ever emitted with an empty right-hand side.
 */
function formatIecCall(
  sfbNum: number,
  dbNum: number,
  entries: ReadonlyArray<readonly [string, string | undefined]>
): string {
  const params: string[] = [];
  for (const [name, rawVal] of entries) {
    const val = (rawVal || '').trim();
    if (val) {
      params.push(`${name}:= ${val}`);
    }
  }
  return `CALL SFB ${sfbNum}, DB ${dbNum} (${params.join(', ')});`;
}

function formatS5Time(el: ElementNode): string {
  const raw = sanitizeAscii(normalizeAddress(el.tv || '')).replace(/\s+/g, '');
  if (/^S5T#(\d+(H|MS|M|S))+$/.test(raw)) {
    return raw;
  }
  return formatMsToS5T(getTimerPresetMs(el));
}

function formatIecTime(el: ElementNode): string {
  const ms = Math.max(0, Math.round(getTimerPresetMs(el)));
  if (ms >= 3600000 && ms % 3600000 === 0) return `T#${ms / 3600000}H`;
  if (ms >= 60000 && ms % 60000 === 0) return `T#${ms / 60000}M`;
  if (ms >= 1000 && ms % 1000 === 0) return `T#${ms / 1000}S`;
  return `T#${ms}MS`;
}

function formatCounterPreset(el: ElementNode): number {
  const raw = el.presetValue ?? 5;
  if (!Number.isFinite(raw)) return 5;
  return Math.max(0, Math.min(999, Math.trunc(raw)));
}

function isRealOperand(raw: string | undefined): boolean {
  const s = sanitizeAscii(normalizeAddress(raw || '')).replace(/\s+/g, '');
  if (!s) return false;
  if (/^[+-]?\d+\.\d+(E[+-]?\d+)?$/.test(s)) return true;
  if (/^(MD|ID|QD|LD|PID|PQD|DBD)\d+$/.test(s)) return true;
  return false;
}

function formatWordOrNumericOperand(
  raw: string | undefined,
  fallback: string,
  asReal = false
): string {
  const compact = sanitizeAscii(normalizeAddress(raw || '')).replace(/\s+/g, '');
  if (!compact) return fallback;

  // Numeric literal (integer or floating point)
  if (/^[+-]?\d+(\.\d+)?(E[+-]?\d+)?$/.test(compact)) {
    if (asReal && !compact.includes('.') && !compact.includes('E')) {
      return `${compact}.0`;
    }
    return compact;
  }

  // S7 typed constants (W#16#..., DW#16#..., 2#..., B#16#...)
  if (/^(W#|DW#|B#|2#|16#)/.test(compact)) {
    return compact;
  }

  return formatAwlAddress(compact, fallback);
}

function parseShiftConstCount(raw: string | undefined): number | null {
  const compact = sanitizeAscii(normalizeAddress(raw || '')).replace(/\s+/g, '');
  if (!/^\d+$/.test(compact)) return null;
  const n = parseInt(compact, 10);
  if (!Number.isFinite(n) || n < 0 || n > 15) return null;
  return n;
}

function classifyIecOutOperand(
  rawOut: string | undefined
): { qAddr?: string; valueAddr?: string } {
  const trimmed = (rawOut || '').trim();
  if (!trimmed) return {};
  const bit = parseBitAddress(trimmed);
  if (bit) {
    return { qAddr: `${bit.kind} ${bit.byte}.${bit.bit}` };
  }
  const compact = sanitizeAscii(normalizeAddress(trimmed)).replace(/\s+/g, '');
  if (/^([IQML][BWD]|PI[BWD]|PQ[BWD]|AIW|AQW)\d+$/.test(compact)) {
    return { valueAddr: formatAwlAddress(compact) };
  }
  return {};
}

function emitEnEnoBox(
  bodyLines: string[],
  usesOverflowCheck: boolean,
  hasPrecedingRungLogic: boolean,
  isAtNetworkEnd: boolean,
  ctx: AwlExportContext
): string[] {
  const label = allocateInternalLabel(ctx);
  const lines: string[] = [];
  if (!hasPrecedingRungLogic) {
    lines.push('SET;');
  }
  lines.push(`JNB ${label};`);
  lines.push(...bodyLines);
  if (isAtNetworkEnd) {
    lines.push(`${label}: NOP 0;`);
  } else {
    if (usesOverflowCheck) {
      lines.push('AN OV;', 'SAVE;', 'CLR;');
    } else {
      lines.push('SET;', 'SAVE;', 'CLR;');
    }
    lines.push(`${label}: A BR;`);
  }
  return lines;
}

/**
 * Emits AWL statements for a single ElementNode across all 65 ElementType values.
 */
function emitElement(
  el: ElementNode,
  ctx: AwlExportContext,
  options: {
    isOrFirst?: boolean;
    hasPrecedingRungLogic: boolean;
    isTopLevelFirst: boolean;
    isAtNetworkEnd: boolean;
    depth: number;
    terminalCoilAddr?: string;
  }
): string[] {
  const {
    isOrFirst = false,
    hasPrecedingRungLogic,
    isTopLevelFirst,
    isAtNetworkEnd,
    depth,
    terminalCoilAddr,
  } = options;
  const rawAddr = (el.address || '').trim();
  const addr = formatAwlAddress(rawAddr, 'M 0.0');

  switch (el.type) {
    // --- Stage 1: Bit logic contacts, coils, edges, flip-flops, jumps ---
    case 'NO':
      return [`${isOrFirst ? 'O' : 'A'} ${addr};`];

    case 'NC':
      return [`${isOrFirst ? 'ON' : 'AN'} ${addr};`];

    case 'NOT':
      return ['NOT;'];

    case 'COIL':
      return [`= ${addr};`];

    case 'NCOIL':
      return ['NOT;', `= ${addr};`];

    case 'SET':
      return [`S ${addr};`];

    case 'RESET':
      return [`R ${addr};`];

    case 'MID':
      // Midline output writes current RLO and continues series logic
      return [`= ${addr};`];

    case 'SAVE':
      return ['SAVE;'];

    case 'P': {
      const edgeBit = resolveEdgeBit(el, ctx);
      const lines: string[] = [];
      if (rawAddr) {
        lines.push(`A ${addr};`);
      }
      lines.push(`FP ${edgeBit};`);
      return lines;
    }

    case 'N': {
      const edgeBit = resolveEdgeBit(el, ctx);
      const lines: string[] = [];
      if (rawAddr) {
        lines.push(`A ${addr};`);
      }
      lines.push(`FN ${edgeBit};`);
      return lines;
    }

    case 'POS_COIL': {
      const edgeBit = resolveEdgeBit(el, ctx);
      return [`FP ${edgeBit};`, `= ${addr};`];
    }

    case 'NEG_COIL': {
      const edgeBit = resolveEdgeBit(el, ctx);
      return [`FN ${edgeBit};`, `= ${addr};`];
    }

    case 'POS_BOX': {
      const edgeBit = resolveEdgeBit(el, ctx);
      return [`FP ${edgeBit};`];
    }

    case 'NEG_BOX': {
      const edgeBit = resolveEdgeBit(el, ctx);
      return [`FN ${edgeBit};`];
    }

    case 'SR': {
      // Reset-dominant: S first, then R1, then A addr;
      const lines: string[] = [];
      const sPin = emitPinLogic(
        el.pinSRow,
        undefined,
        true,
        hasPrecedingRungLogic,
        ctx,
        depth + 1
      );
      if (sPin.hasLogic) {
        lines.push(...sPin.lines);
        lines.push(`S ${addr};`);
      } else {
        lines.push('NOP 0;');
      }

      const rPin = emitPinLogic(el.pinRRow, el.pin2, false, false, ctx, depth + 1);
      if (rPin.hasLogic) {
        lines.push(...rPin.lines);
        lines.push(`R ${addr};`);
      } else {
        lines.push('NOP 0;');
      }

      lines.push(`A ${addr};`);
      return lines;
    }

    case 'RS': {
      // Set-dominant: R first, then S1, then A addr;
      const lines: string[] = [];
      const rPin = emitPinLogic(
        el.pinRRow,
        undefined,
        true,
        hasPrecedingRungLogic,
        ctx,
        depth + 1
      );
      if (rPin.hasLogic) {
        lines.push(...rPin.lines);
        lines.push(`R ${addr};`);
      } else {
        lines.push('NOP 0;');
      }

      const sPin = emitPinLogic(el.pinSRow, el.pin2, false, false, ctx, depth + 1);
      if (sPin.hasLogic) {
        lines.push(...sPin.lines);
        lines.push(`S ${addr};`);
      } else {
        lines.push('NOP 0;');
      }

      lines.push(`A ${addr};`);
      return lines;
    }

    case 'JMP': {
      const label = resolveAwlLabel(rawAddr, ctx);
      return [`JC ${label};`];
    }

    case 'JMPN': {
      const label = resolveAwlLabel(rawAddr, ctx);
      return [`JCN ${label};`];
    }

    case 'LBL': {
      if (!isTopLevelFirst) {
        // In STEP 7 LAD, jump labels belong at the beginning of a network
        flagCurrentNetworkStl(ctx);
      }
      const label = resolveAwlLabel(rawAddr, ctx);
      return [`${label}: NOP 0;`];
    }

    // --- Stage 2: Classic S5 Timer Boxes ---
    case 'S_PULSE':
    case 'S_PEXT':
    case 'S_ODT':
    case 'S_ODTS':
    case 'S_OFFDT': {
      const tAddr = formatAwlAddress(rawAddr, 'T 0');
      const tv = formatS5Time(el);
      const op = S5_TIMER_OPCODE[el.type] || 'SD';
      const lines: string[] = [];

      const sPin = emitPinLogic(
        el.pinSRow,
        undefined,
        true,
        hasPrecedingRungLogic,
        ctx,
        depth + 1
      );
      if (sPin.hasLogic) {
        lines.push(...sPin.lines);
        lines.push(`L ${tv};`);
        lines.push(`${op} ${tAddr};`);
      } else {
        lines.push('NOP 0;');
      }

      const rPin = emitPinLogic(el.pinRRow, el.pin2, false, false, ctx, depth + 1);
      if (rPin.hasLogic) {
        lines.push(...rPin.lines);
        lines.push(`R ${tAddr};`);
      } else {
        lines.push('NOP 0;');
      }

      // BI and BCD slots (unconnected)
      lines.push('NOP 0;');
      lines.push('NOP 0;');

      // Q slot last, then continue series logic
      lines.push(`A ${tAddr};`);
      if (isAtNetworkEnd) {
        flagCurrentNetworkStl(ctx);
      }
      return lines;
    }

    // --- Stage 2: Classic S5 Timer Coils ---
    case 'SP_COIL':
    case 'SE_COIL':
    case 'SD_COIL':
    case 'SS_COIL':
    case 'SF_COIL': {
      const tAddr = formatAwlAddress(rawAddr, 'T 0');
      const tv = formatS5Time(el);
      const op = S5_TIMER_OPCODE[el.type] || 'SD';
      return [`L ${tv};`, `${op} ${tAddr};`];
    }

    // --- Stage 2: IEC Timer Boxes (TON=SFB 4, TOF=SFB 5, TP=SFB 3) ---
    case 'TON':
    case 'TOF':
    case 'TP': {
      const sfbNum = IEC_SFB_NUMBER[el.type];
      const dbNum = allocateIecInstanceDb(sfbNum, ctx);
      const pt = formatIecTime(el);
      const lines: string[] = [];

      const inPin = emitPinLogic(
        el.pinInRow,
        undefined,
        true,
        hasPrecedingRungLogic,
        ctx,
        depth + 1
      );
      let inTempBit: string | undefined;
      if (inPin.hasLogic) {
        inTempBit = allocateNetworkTempBit(ctx);
        lines.push(...inPin.lines);
        lines.push(`= ${inTempBit};`);
      } else {
        lines.push('NOP 0;');
      }

      // Standard STEP 7 SFB 3/4/5 has no separate Reset (R) input pin
      const hasUnsupportedResetPin =
        (el.pinRRow && el.pinRRow.length > 0) || Boolean(el.pin2?.address);
      if (hasUnsupportedResetPin) {
        flagCurrentNetworkStl(ctx);
      }

      const outInfo = classifyIecOutOperand(el.out);
      const connectedQAddr = outInfo.qAddr || terminalCoilAddr;
      const qParamAddr = connectedQAddr || allocateNetworkTempBit(ctx);
      if (isAtNetworkEnd && !connectedQAddr) {
        flagCurrentNetworkStl(ctx);
      }

      lines.push('BLD 103;');
      lines.push(
        formatIecCall(sfbNum, dbNum, [
          ['IN', inTempBit],
          ['PT', pt],
          ['Q', qParamAddr],
          ['ET', outInfo.valueAddr],
        ])
      );
      lines.push('NOP 0;');

      // If series logic continues after this IEC box (and wasn't consumed as terminalCoilAddr)
      if (!isAtNetworkEnd && !terminalCoilAddr) {
        lines.push(`A ${qParamAddr};`);
      }

      return lines;
    }

    // --- Stage 2: Classic S5 Counter Boxes ---
    case 'S_CU': {
      const cAddr = formatAwlAddress(rawAddr, 'C 0');
      const pv = formatCounterPreset(el);
      const lines: string[] = [];

      const cuPin = emitPinLogic(
        el.pinInRow,
        undefined,
        true,
        hasPrecedingRungLogic,
        ctx,
        depth + 1
      );
      if (cuPin.hasLogic) {
        lines.push(...cuPin.lines);
        lines.push(`CU ${cAddr};`);
      } else {
        lines.push('NOP 0;');
      }

      lines.push('BLD 101;');

      const sPin = emitPinLogic(el.pinSRow, el.pinS, false, false, ctx, depth + 1);
      if (sPin.hasLogic) {
        lines.push(...sPin.lines);
        lines.push(`L C#${pv};`);
        lines.push(`S ${cAddr};`);
      } else {
        lines.push('NOP 0;', 'NOP 0;');
      }

      const rPin = emitPinLogic(el.pinRRow, el.pin2, false, false, ctx, depth + 1);
      if (rPin.hasLogic) {
        lines.push(...rPin.lines);
        lines.push(`R ${cAddr};`);
      } else {
        lines.push('NOP 0;');
      }

      // CV and CV_BCD slots (unconnected)
      lines.push('NOP 0;');
      lines.push('NOP 0;');

      // Q slot
      lines.push(`A ${cAddr};`);
      if (isAtNetworkEnd) {
        flagCurrentNetworkStl(ctx);
      }
      return lines;
    }

    case 'S_CD': {
      const cAddr = formatAwlAddress(rawAddr, 'C 0');
      const pv = formatCounterPreset(el);
      const lines: string[] = [];

      const cdPin = emitPinLogic(
        el.pinCDRow,
        undefined,
        true,
        hasPrecedingRungLogic,
        ctx,
        depth + 1
      );
      if (cdPin.hasLogic) {
        lines.push(...cdPin.lines);
        lines.push(`CD ${cAddr};`);
      } else {
        lines.push('NOP 0;');
      }

      lines.push('BLD 101;');

      const sPin = emitPinLogic(el.pinSRow, el.pinS, false, false, ctx, depth + 1);
      if (sPin.hasLogic) {
        lines.push(...sPin.lines);
        lines.push(`L C#${pv};`);
        lines.push(`S ${cAddr};`);
      } else {
        lines.push('NOP 0;', 'NOP 0;');
      }

      const rPin = emitPinLogic(el.pinRRow, el.pin2, false, false, ctx, depth + 1);
      if (rPin.hasLogic) {
        lines.push(...rPin.lines);
        lines.push(`R ${cAddr};`);
      } else {
        lines.push('NOP 0;');
      }

      lines.push('NOP 0;');
      lines.push('NOP 0;');
      lines.push(`A ${cAddr};`);
      if (isAtNetworkEnd) {
        flagCurrentNetworkStl(ctx);
      }
      return lines;
    }

    case 'S_CUD': {
      const cAddr = formatAwlAddress(rawAddr, 'C 0');
      const pv = formatCounterPreset(el);
      const lines: string[] = [];

      const cuPin = emitPinLogic(
        el.pinInRow,
        undefined,
        true,
        hasPrecedingRungLogic,
        ctx,
        depth + 1
      );
      if (cuPin.hasLogic) {
        lines.push(...cuPin.lines);
        lines.push(`CU ${cAddr};`);
      } else {
        lines.push('NOP 0;');
      }

      const cdPin = emitPinLogic(el.pinCDRow, el.pinCD, false, false, ctx, depth + 1);
      if (cdPin.hasLogic) {
        lines.push(...cdPin.lines);
        lines.push(`CD ${cAddr};`);
      } else {
        lines.push('NOP 0;');
      }

      lines.push('BLD 101;');

      const sPin = emitPinLogic(el.pinSRow, el.pinS, false, false, ctx, depth + 1);
      if (sPin.hasLogic) {
        lines.push(...sPin.lines);
        lines.push(`L C#${pv};`);
        lines.push(`S ${cAddr};`);
      } else {
        lines.push('NOP 0;', 'NOP 0;');
      }

      const rPin = emitPinLogic(el.pinRRow, el.pin2, false, false, ctx, depth + 1);
      if (rPin.hasLogic) {
        lines.push(...rPin.lines);
        lines.push(`R ${cAddr};`);
      } else {
        lines.push('NOP 0;');
      }

      lines.push('NOP 0;');
      lines.push('NOP 0;');
      lines.push(`A ${cAddr};`);
      if (isAtNetworkEnd) {
        flagCurrentNetworkStl(ctx);
      }
      return lines;
    }

    // --- Stage 2: Classic S5 Counter Coils ---
    case 'CU_COIL': {
      const cAddr = formatAwlAddress(rawAddr, 'C 0');
      return [`CU ${cAddr};`];
    }

    case 'CD_COIL': {
      const cAddr = formatAwlAddress(rawAddr, 'C 0');
      return [`CD ${cAddr};`];
    }

    case 'SC_COIL': {
      const cAddr = formatAwlAddress(rawAddr, 'C 0');
      const pv = formatCounterPreset(el);
      return [`L C#${pv};`, `S ${cAddr};`];
    }

    // --- Stage 2: IEC Counter Boxes (CTU=SFB 0, CTD=SFB 1) ---
    case 'CTU':
    case 'CTD': {
      const isCtu = el.type === 'CTU';
      const sfbNum = IEC_SFB_NUMBER[el.type];
      const dbNum = allocateIecInstanceDb(sfbNum, ctx);
      const pv = String(formatCounterPreset(el));
      const lines: string[] = [];

      const countPin = emitPinLogic(
        isCtu ? el.pinInRow : el.pinCDRow,
        undefined,
        true,
        hasPrecedingRungLogic,
        ctx,
        depth + 1
      );
      let countTempBit: string | undefined;
      if (countPin.hasLogic) {
        countTempBit = allocateNetworkTempBit(ctx);
        lines.push(...countPin.lines);
        lines.push(`= ${countTempBit};`);
      } else {
        lines.push('NOP 0;');
      }

      const secondPin = emitPinLogic(el.pinRRow, el.pin2, false, false, ctx, depth + 1);
      let secondTempBit: string | undefined;
      if (secondPin.hasLogic) {
        secondTempBit = allocateNetworkTempBit(ctx);
        lines.push(...secondPin.lines);
        lines.push(`= ${secondTempBit};`);
      } else {
        lines.push('NOP 0;');
      }

      const outInfo = classifyIecOutOperand(el.out);
      const connectedQAddr = outInfo.qAddr || terminalCoilAddr;
      const qParamAddr = connectedQAddr || allocateNetworkTempBit(ctx);
      if (isAtNetworkEnd && !connectedQAddr) {
        flagCurrentNetworkStl(ctx);
      }

      lines.push('BLD 103;');
      lines.push(
        formatIecCall(sfbNum, dbNum, [
          [isCtu ? 'CU' : 'CD', countTempBit],
          [isCtu ? 'R' : 'LD', secondTempBit],
          ['PV', pv],
          ['Q', qParamAddr],
          ['CV', outInfo.valueAddr],
        ])
      );
      lines.push('NOP 0;');

      if (!isAtNetworkEnd && !terminalCoilAddr) {
        lines.push(`A ${qParamAddr};`);
      }

      return lines;
    }

    // --- Stage 2: Comparators (INT, or REAL when operands clearly indicate REAL) ---
    case 'CMP_EQ':
    case 'CMP_NE':
    case 'CMP_GT':
    case 'CMP_LT':
    case 'CMP_GE':
    case 'CMP_LE': {
      const cmpOp = CMP_OPS[el.type] || '==';
      const useReal = isRealOperand(el.in1) || isRealOperand(el.in2);
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 0', useReal);
      const in2 = formatWordOrNumericOperand(el.in2, useReal ? '0.0' : '0', useReal);
      return ['A(;', `L ${in1};`, `L ${in2};`, `${cmpOp}${useReal ? 'R' : 'I'};`, ');'];
    }

    // --- Stage 2: EN/ENO Converters ---
    case 'INV_I': {
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 0');
      const out = formatWordOrNumericOperand(el.out, 'MW 2');
      return emitEnEnoBox(
        [`L ${in1};`, 'INVI;', `T ${out};`],
        false,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    case 'NEG_I': {
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 0');
      const out = formatWordOrNumericOperand(el.out, 'MW 2');
      return emitEnEnoBox(
        [`L ${in1};`, 'NEGI;', `T ${out};`],
        true,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    case 'BCD_I': {
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 0');
      const out = formatWordOrNumericOperand(el.out, 'MW 2');
      return emitEnEnoBox(
        [`L ${in1};`, 'BTI;', `T ${out};`],
        false,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    case 'I_BCD': {
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 0');
      const out = formatWordOrNumericOperand(el.out, 'MW 2');
      return emitEnEnoBox(
        [`L ${in1};`, 'ITB;', `T ${out};`],
        true,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    // --- Stage 2: EN/ENO Integer Math ---
    case 'ADD_I':
    case 'SUB_I':
    case 'MUL_I':
    case 'DIV_I': {
      const op =
        el.type === 'ADD_I'
          ? '+I'
          : el.type === 'SUB_I'
            ? '-I'
            : el.type === 'MUL_I'
              ? '*I'
              : '/I';
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 0');
      const in2 = formatWordOrNumericOperand(el.in2, '1');
      const out = formatWordOrNumericOperand(el.out, 'MW 2');
      return emitEnEnoBox(
        [`L ${in1};`, `L ${in2};`, `${op};`, `T ${out};`],
        true,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    // --- Stage 2: EN/ENO Real Math ---
    case 'ADD_R':
    case 'SUB_R':
    case 'MUL_R':
    case 'DIV_R': {
      const op =
        el.type === 'ADD_R'
          ? '+R'
          : el.type === 'SUB_R'
            ? '-R'
            : el.type === 'MUL_R'
              ? '*R'
              : '/R';
      const in1 = formatWordOrNumericOperand(el.in1, 'MD 0', true);
      const in2 = formatWordOrNumericOperand(el.in2, '1.0', true);
      const out = formatWordOrNumericOperand(el.out, 'MD 4', true);
      return emitEnEnoBox(
        [`L ${in1};`, `L ${in2};`, `${op};`, `T ${out};`],
        true,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    // --- Stage 2: EN/ENO MOVE ---
    case 'MOVE': {
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 0');
      const out = formatWordOrNumericOperand(el.out, 'MW 2');
      return emitEnEnoBox(
        [`L ${in1};`, `T ${out};`],
        false,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    // --- Stage 2: EN/ENO Word Logic ---
    case 'WAND_W':
    case 'WOR_W':
    case 'WXOR_W': {
      const op = el.type === 'WAND_W' ? 'AW' : el.type === 'WOR_W' ? 'OW' : 'XOW';
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 0');
      const in2 = formatWordOrNumericOperand(el.in2, '1');
      const out = formatWordOrNumericOperand(el.out, 'MW 2');
      return emitEnEnoBox(
        [`L ${in1};`, `L ${in2};`, `${op};`, `T ${out};`],
        false,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    // --- Stage 2: EN/ENO Shifts (SLW / SRW do not set OV; use SET/SAVE/CLR) ---
    case 'SHL_W':
    case 'SHR_W': {
      const op = el.type === 'SHL_W' ? 'SLW' : 'SRW';
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 0');
      const out = formatWordOrNumericOperand(el.out, 'MW 2');
      const constCount = parseShiftConstCount(el.in2);
      const body =
        constCount !== null
          ? [`L ${in1};`, `${op} ${constCount};`, `T ${out};`]
          : [`L ${in1};`, `L ${formatWordOrNumericOperand(el.in2, '1')};`, `${op};`, `T ${out};`];
      return emitEnEnoBox(body, false, hasPrecedingRungLogic, isAtNetworkEnd, ctx);
    }

    // --- Analog FBs: EN/ENO boxes. SCALE/UNSCALE map to the real TI-S7
    // FC105/FC106 calls; the other FBs have no single classic S7-300 block,
    // so they export as a commented CALL placeholder (params in the comment)
    // and the network is flagged as possibly remaining STL. ---
    case 'SCALE':
    case 'UNSCALE': {
      const par = getAnalogParams(el);
      const fc = el.type === 'SCALE' ? 105 : 106;
      const in1 = formatWordOrNumericOperand(
        el.in1,
        el.type === 'SCALE' ? 'PIW 0' : 'MW 20',
        el.type === 'UNSCALE'
      );
      const out = formatWordOrNumericOperand(
        el.out,
        el.type === 'SCALE' ? 'MW 20' : 'PQW 0',
        el.type === 'SCALE'
      );
      const real = (v?: number) => `${(v ?? 0).toFixed(1)}`;
      return emitEnEnoBox(
        [
          `// ${el.type} FC${fc}: LO_LIM=${real(par.lo)} HI_LIM=${real(par.hi)} BIPOLAR=${par.bipolar ? 'TRUE' : 'FALSE'} RET_VAL error bit ${addr}`,
          `CALL FC ${fc} (`,
          `  IN := ${in1},`,
          `  LO_LIM := ${real(par.lo)},`,
          `  HI_LIM := ${real(par.hi)},`,
          `  BIPOLAR := ${par.bipolar ? 'TRUE' : 'FALSE'},`,
          `  RET_VAL := MW 100,`,
          `  OUT := ${out});`,
        ],
        false,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    case 'LIMIT':
    case 'FILTER':
    case 'RAMP':
    case 'AVG':
    case 'TOTALIZER': {
      const par = getAnalogParams(el);
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 20', true);
      const out = formatWordOrNumericOperand(el.out, 'MW 22', true);
      const paramText =
        el.type === 'LIMIT'
          ? `MN=${par.mn ?? par.lo ?? 0} MX=${par.mx ?? par.hi ?? 100}`
          : el.type === 'FILTER'
            ? `TAU_MS=${par.tauMs ?? 1000}`
            : el.type === 'RAMP'
              ? `RATE_UP=${par.rateUp ?? 10}/s RATE_DOWN=${par.rateDown ?? 10}/s`
              : el.type === 'AVG'
                ? `N=${par.samples ?? 10}`
                : `UNIT=per ${par.unit ?? 'h'}${par.resetAddr ? ` RESET=${formatAwlAddress(par.resetAddr)}` : ''}`;
      flagCurrentNetworkStl(ctx);
      return emitEnEnoBox(
        [
          `// ${el.type} (simulator FB, no classic S7-300 block) ${paramText}`,
          `L ${in1};`,
          `T ${out};`,
        ],
        false,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    case 'HYSTERESIS': {
      const par = getAnalogParams(el);
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 20', true);
      flagCurrentNetworkStl(ctx);
      return emitEnEnoBox(
        [
          `// HYSTERESIS (simulator FB) ON>=${par.hi ?? 80} OFF<=${par.lo ?? 20} Q=${addr}`,
          `L ${in1};`,
          `A ${addr};`,
        ],
        false,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    case 'PID': {
      const par = getAnalogParams(el);
      const sp = formatWordOrNumericOperand(el.in1, '50.0', true);
      const pv = formatWordOrNumericOperand(el.in2, 'MW 20', true);
      const out = formatWordOrNumericOperand(el.out, 'MW 28', true);
      flagCurrentNetworkStl(ctx);
      return emitEnEnoBox(
        [
          `// PID CONT_C (FB41 + instance DB to be created in the project): GAIN=${par.kp ?? 1} TI_MS=${par.tiMs ?? 0} TD_MS=${par.tdMs ?? 0} OUT ${par.lo ?? 0}..${par.hi ?? 100}%${par.manual ? ` MAN=${par.manualValue ?? 0}` : ''}`,
          `CALL FB 41, DB 41 (`,
          `  SP_INT := ${sp},`,
          `  PV_IN := ${pv},`,
          `  LMN := ${out});`,
        ],
        false,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    default: {
      const _exhaustive: never = el.type;
      return _exhaustive;
    }
  }
}

/**
 * Emits a parallel BranchNode in SIMATIC Manager AWL syntax:
 * - Single-contact legs: A(; O I 0.0; O Q 0.0; );
 * - Multi-element / nested legs: A(; O(; A ...; AN ...; ); O ...; );
 * - Simple parallel output coils (COIL/SET/RESET): emitted sequentially on shared RLO.
 * - Unclosed or non-LAD parallel output topologies: best-effort STL + flagged in stlNetworks.
 */
function emitBranch(
  branch: BranchNode,
  ctx: AwlExportContext,
  depth: number,
  hasPrecedingRungLogic: boolean,
  isAtNetworkEnd: boolean
): string[] {
  if (branch.closed === false) {
    const mainLeg = branch.branches[0] ?? [];
    const hasSecondaryContent = branch.branches.slice(1).some((leg) => leg.length > 0);
    if (hasSecondaryContent) {
      flagCurrentNetworkStl(ctx);
    }
    if (mainLeg.length === 0) return [];
    return emitSeries(mainLeg, ctx, depth, false, hasPrecedingRungLogic, isAtNetworkEnd);
  }

  const nonEmptyLegs = branch.branches.filter((leg) => leg.length > 0);
  if (nonEmptyLegs.length === 0) return [];
  if (nonEmptyLegs.length === 1) {
    return emitSeries(nonEmptyLegs[0], ctx, depth, false, hasPrecedingRungLogic, isAtNetworkEnd);
  }

  // Parallel output coils at the end of a rung (e.g. Q0.0 || Q0.1)
  const allSimpleParallelCoils = nonEmptyLegs.every(
    (leg) =>
      leg.length === 1 &&
      leg[0].kind === 'ELEMENT' &&
      STAGE1_SIMPLE_PARALLEL_COILS.has(leg[0].type)
  );
  if (allSimpleParallelCoils) {
    const lines: string[] = [];
    nonEmptyLegs.forEach((leg, legIdx) => {
      lines.push(
        ...emitElement(leg[0] as ElementNode, ctx, {
          hasPrecedingRungLogic,
          isTopLevelFirst: false,
          isAtNetworkEnd: isAtNetworkEnd && legIdx === nonEmptyLegs.length - 1,
          depth,
        })
      );
    });
    return lines;
  }

  // Complex parallel branches containing outputs/boxes cannot wrap cleanly inside A(; ... );
  if (nonEmptyLegs.some((leg) => containsOutputOrBox(leg))) {
    flagCurrentNetworkStl(ctx);
    const lines: string[] = [];
    nonEmptyLegs.forEach((leg, legIdx) => {
      lines.push(
        ...emitSeries(
          leg,
          ctx,
          depth + 1,
          false,
          hasPrecedingRungLogic,
          isAtNetworkEnd && legIdx === nonEmptyLegs.length - 1
        )
      );
    });
    return lines;
  }

  // STEP 7 S7-300/400 nesting stack limit is 7 levels
  if (depth >= 7) {
    flagCurrentNetworkStl(ctx);
  }

  const lines: string[] = ['A(;'];

  for (const leg of nonEmptyLegs) {
    if (leg.length === 1 && isSimpleBitContact(leg[0])) {
      lines.push(
        ...emitElement(leg[0], ctx, {
          isOrFirst: true,
          hasPrecedingRungLogic: false,
          isTopLevelFirst: false,
          isAtNetworkEnd: false,
          depth: depth + 1,
        })
      );
    } else if (
      leg.length > 1 &&
      isSimpleBitContact(leg[0]) &&
      nonEmptyLegs.length === 2 &&
      nonEmptyLegs[0] === leg &&
      nonEmptyLegs[1].length === 1 &&
      isSimpleBitContact(nonEmptyLegs[1][0])
    ) {
      // 2-leg branch where leg 1 is series contacts and leg 2 is a single contact:
      // A(; O I 0.0; AN I 0.2; O Q 0.0; ); preserves exact S7 RLO evaluation & LAD conversion
      lines.push(
        ...emitElement(leg[0], ctx, {
          isOrFirst: true,
          hasPrecedingRungLogic: false,
          isTopLevelFirst: false,
          isAtNetworkEnd: false,
          depth: depth + 1,
        })
      );
      lines.push(...emitSeries(leg.slice(1), ctx, depth + 1, false, true, false));
    } else {
      // Multi-element or nested leg wrapped in O(; ... ); for exact S7 OR-of-AND semantics
      if (depth + 1 >= 7) {
        flagCurrentNetworkStl(ctx);
      }
      lines.push('O(;');
      lines.push(...emitSeries(leg, ctx, depth + 2, false, false, false));
      lines.push(');');
    }
  }

  lines.push(');');
  return lines;
}

function emitSeries(
  nodes: LadderNode[],
  ctx: AwlExportContext,
  depth = 0,
  isTopLevelNetwork = false,
  initialPrecedingLogic = false,
  seriesAtNetworkEnd = false
): string[] {
  const lines: string[] = [];
  let hasLogic = initialPrecedingLogic;

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const isLast = i === nodes.length - 1;
    const isAtNetworkEnd = seriesAtNetworkEnd && isLast;

    if (node.kind === 'ELEMENT') {
      // If an IEC timer/counter box is immediately followed by a single terminal COIL,
      // bind that coil directly to Q:= in the SFB CALL and consume the terminal coil.
      let terminalCoilAddr: string | undefined;
      let consumedNextCoil = false;
      if (
        IEC_BOX_SET.has(node.type) &&
        seriesAtNetworkEnd &&
        i + 1 === nodes.length - 1 &&
        !classifyIecOutOperand(node.out).qAddr
      ) {
        const nextNode = nodes[i + 1];
        if (nextNode.kind === 'ELEMENT' && nextNode.type === 'COIL') {
          terminalCoilAddr = formatAwlAddress(nextNode.address, 'Q 0.0');
          consumedNextCoil = true;
        }
      }

      const emitted = emitElement(node, ctx, {
        hasPrecedingRungLogic: hasLogic,
        isTopLevelFirst: isTopLevelNetwork && i === 0,
        isAtNetworkEnd: isAtNetworkEnd || consumedNextCoil,
        depth,
        terminalCoilAddr,
      });
      lines.push(...emitted);
      if (node.type !== 'LBL') {
        hasLogic = true;
      }
      if (consumedNextCoil) {
        i += 1;
      }
    } else {
      const emitted = emitBranch(node, ctx, depth, hasLogic, isAtNetworkEnd);
      lines.push(...emitted);
      if (emitted.length > 0) {
        hasLogic = true;
      }
    }
  }

  return lines;
}

function emitNetwork(net: Network, index: number, ctx: AwlExportContext): string[] {
  const networkNumber = index + 1;
  ctx.currentNetworkNumber = networkNumber;
  ctx.nextTempBitIndex = 0;

  const title = sanitizeAwlTitle(net.title, networkNumber);
  const lines: string[] = ['NETWORK', `TITLE = ${title}`];

  const asciiComment = sanitizeAscii(net.comment || '');
  if (asciiComment && /[A-Za-z0-9]/.test(asciiComment)) {
    lines.push(`// ${asciiComment}`);
  }

  if (net.nodes.length === 0) {
    lines.push('NOP 0;');
    return lines;
  }

  const body = emitSeries(net.nodes, ctx, 0, true, false, true);
  if (body.length === 0) {
    lines.push('NOP 0;');
  } else {
    lines.push(...body);
  }

  return lines;
}

function extractNetworks(project: AwlExportProject): Network[] {
  if ('snapshot' in project && project.snapshot && Array.isArray(project.snapshot.networks)) {
    return project.snapshot.networks;
  }
  if ('networks' in project && Array.isArray(project.networks)) {
    return project.networks;
  }
  return [];
}

/**
 * Generates a SIMATIC Manager OB1 (.awl) external source file for the given project.
 * Output is pure ASCII with CRLF (\r\n) line endings and exact OB 1 VAR_TEMP skeleton.
 */
export function generateOb1Awl(project: AwlExportProject): AwlExportResult {
  const networks = extractNetworks(project);
  const ctx: AwlExportContext = {
    instanceDbBlocks: [],
    nextInstanceDb: 101,
    nextInternalLabel: 1,
    labelMap: new Map<string, string>(),
    usedLabels: new Set<string>(),
    nextUserLabelSeq: 1,
    usedMBits: collectUsedMBits(networks),
    stlNetworkSet: new Set<number>(),
    currentNetworkNumber: 1,
    nextTempBitIndex: 0,
  };

  const networkSections: string[][] =
    networks.length > 0
      ? networks.map((net, idx) => emitNetwork(net, idx, ctx))
      : [['NETWORK', 'TITLE = Network 1', 'NOP 0;']];

  const ob1Lines: string[] = [
    'ORGANIZATION_BLOCK OB 1',
    'TITLE = "Main Program Sweep (Cycle)"',
    'VERSION : 0.1',
    'VAR_TEMP',
    'OB1_EV_CLASS : BYTE;',
    'OB1_SCAN_1 : BYTE;',
    'OB1_PRIORITY : BYTE;',
    'OB1_OB_NUMBR : BYTE;',
    'OB1_RESERVED_1 : BYTE;',
    'OB1_RESERVED_2 : BYTE;',
    'OB1_PREV_CYCLE : INT;',
    'OB1_MIN_CYCLE : INT;',
    'OB1_MAX_CYCLE : INT;',
    'OB1_DATE_TIME : DATE_AND_TIME;',
    'END_VAR',
    'BEGIN',
  ];

  networkSections.forEach((sec, idx) => {
    if (idx > 0) {
      ob1Lines.push('');
    }
    ob1Lines.push(...sec);
  });

  ob1Lines.push('END_ORGANIZATION_BLOCK');

  const topBlocks: string[] = [
    ...ctx.instanceDbBlocks,
    ob1Lines.join(CRLF),
  ];

  // Enforce strict printable ASCII + CRLF line endings
  const rawContent = `${topBlocks.join(CRLF + CRLF)}${CRLF}`;
  const asciiContent = rawContent
    .replace(/\r\n|\r|\n/g, CRLF)
    .replace(/[^\r\n\x20-\x7E]/g, ' ');

  const stlNetworks = Array.from(ctx.stlNetworkSet).sort((a, b) => a - b);

  return {
    content: asciiContent,
    filename: sanitizeAwlFilename(project.name),
    stlNetworks,
  };
}

export const generateAwlExport = generateOb1Awl;
