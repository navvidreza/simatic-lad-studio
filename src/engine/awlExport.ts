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
  /** 'tia' = TIA Portal S7-1500 STL dialect (IEC names, no SFB/FC105/FB41). */
  target: 'classic' | 'tia';
  nextScratchBit: number;
  nextScratchMd: number;
  nextScratchMw: number;
  /** Library-style block definitions (FC105/FC106/FC22/FB41/FB902) for classic LAD display. */
  libraryBlocks: string[];
  definedLibraryBlocks: Set<string>;
  /** Classic scratch DATA_BLOCK (avoids MD6000+/MW7000+ out-of-range on S7-300 CPUs). */
  scratchDbNumber: number | null;
  scratchDbEntries: Array<{ name: string; type: 'REAL' | 'DINT' | 'INT' | 'WORD'; offset: number }>;
  nextScratchDbOffset: number;
  usedDbNumbers: Set<number>;
  /** v57: generated wrapper FB variants (params baked in, IN/OUT-only interface). */
  nextVariantFb: number;
  variantFbByKey: Map<string, number>;
  /** v59: baked S_CUD wrapper FBs (FB 918+) and their instance DBs (DB 202+). */
  nextCudFb: number;
  cudFbByKey: Map<string, number>;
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

const STAGE1_SIMPLE_PARALLEL_COILS = new Set<ElementType>(['COIL', 'SET', 'RESET', 'SAVE']);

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
  const bitMatch = /^([IQML])(\d+)\.(\d+)$/.exec(compact);
  if (bitMatch) {
    // Invalid bit numbers (e.g. Q1.8 from auto-increment) carry to next byte,
    // matching the LAD XML exporter: Q1.8 -> Q 2.0.
    const total = parseInt(bitMatch[2], 10) * 8 + parseInt(bitMatch[3], 10);
    return `${bitMatch[1]} ${Math.floor(total / 8)}.${total % 8}`;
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

function collectUsedDbNumbers(networks: Network[]): Set<number> {
  const used = new Set<number>();
  const record = (raw?: string) => {
    if (!raw) return;
    const compact = sanitizeAscii(normalizeAddress(raw)).replace(/\s+/g, '');
    const m = /^DB(\d+)(?:\.|$)/.exec(compact);
    if (m) {
      used.add(parseInt(m[1], 10));
    }
  };
  const walkNodes = (nodes: LadderNode[]) => {
    for (const node of nodes) {
      if (node.kind === 'ELEMENT') {
        record(node.address);
        record(node.in1);
        record(node.in2);
        record(node.out);
        if (node.pinInRow) walkNodes(node.pinInRow);
        if (node.pinSRow) walkNodes(node.pinSRow);
        if (node.pinRRow) walkNodes(node.pinRRow);
        if (node.pinCDRow) walkNodes(node.pinCDRow);
      } else {
        for (const leg of node.branches) walkNodes(leg);
      }
    }
  };
  for (const net of networks) walkNodes(net.nodes);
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

  return allocateFreeMBit(ctx);
}

/** Allocates an unused persistent M bit (M100.0..M255.7, then M10.0..). */
function allocateFreeMBit(ctx: AwlExportContext): string {
  for (const [lo, hi] of [[100, 255], [10, 99]] as const) {
    for (let byte = lo; byte <= hi; byte++) {
      for (let bit = 0; bit <= 7; bit++) {
        const canonical = `M${byte}.${bit}`;
        if (!ctx.usedMBits.has(canonical)) {
          ctx.usedMBits.add(canonical);
          return `M ${byte}.${bit}`;
        }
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

/** TIA Portal system data type for an IEC timer/counter instance DB. */
function iecInstanceDbType(elType: string): string {
  return elType === 'CTU' || elType === 'CTD' ? 'IEC_COUNTER' : 'IEC_TIMER';
}
function iecInstanceDbName(elType: string, dbNum: number): string {
  return elType === 'CTU' || elType === 'CTD'
    ? `IEC_Counter_${dbNum}_DB`
    : `IEC_Timer_${dbNum}_DB`;
}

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
function takeNextFreeDbNumber(ctx: AwlExportContext): number {
  while (ctx.usedDbNumbers.has(ctx.nextInstanceDb) || ctx.nextInstanceDb === ctx.scratchDbNumber) {
    ctx.nextInstanceDb += 1;
  }
  const dbNum = ctx.nextInstanceDb;
  ctx.nextInstanceDb += 1;
  ctx.usedDbNumbers.add(dbNum);
  return dbNum;
}

function allocateIecInstanceDb(elType: string, ctx: AwlExportContext): number {
  const dbNum = takeNextFreeDbNumber(ctx);
  if (ctx.target === 'tia') {
    // S7-1500 has no SFB 0..5: instance DBs are system data types and the
    // call is CALL "TON", "IEC_Timer_101_DB" (Siemens STL reference).
    ctx.instanceDbBlocks.push(
      [
        `DATA_BLOCK "${iecInstanceDbName(elType, dbNum)}"`,
        "{ S7_Optimized_Access := 'TRUE' }",
        'VERSION : 0.1',
        'NON_RETAIN',
        iecInstanceDbType(elType),
        'BEGIN',
        'END_DATA_BLOCK',
      ].join(CRLF)
    );
  } else {
    ctx.instanceDbBlocks.push(
      [`DATA_BLOCK DB ${dbNum}`, `SFB ${IEC_SFB_NUMBER[elType]}`, 'BEGIN', 'END_DATA_BLOCK'].join(CRLF)
    );
  }
  return dbNum;
}

function ensureScratchDb(ctx: AwlExportContext): number {
  if (ctx.scratchDbNumber !== null) return ctx.scratchDbNumber;
  let candidate = 100;
  while (ctx.usedDbNumbers.has(candidate)) {
    candidate += 1;
  }
  ctx.scratchDbNumber = candidate;
  ctx.usedDbNumbers.add(candidate);
  return candidate;
}

function allocateScratchDbField(
  ctx: AwlExportContext,
  dataType: 'REAL' | 'DINT' | 'INT' | 'WORD'
): string {
  const dbNum = ensureScratchDb(ctx);
  const isDword = dataType === 'REAL' || dataType === 'DINT';
  if (isDword && ctx.nextScratchDbOffset % 4 !== 0) {
    const padOffset = ctx.nextScratchDbOffset;
    ctx.scratchDbEntries.push({
      name: `PAD_${padOffset}`,
      type: 'WORD',
      offset: padOffset,
    });
    ctx.nextScratchDbOffset += 2;
  }
  const offset = ctx.nextScratchDbOffset;
  const prefix = dataType === 'REAL' ? 'R' : dataType === 'DINT' ? 'D' : dataType === 'WORD' ? 'W' : 'I';
  ctx.scratchDbEntries.push({
    name: `${prefix}_${offset}`,
    type: dataType,
    offset,
  });
  ctx.nextScratchDbOffset += isDword ? 4 : 2;
  return isDword ? `DB${dbNum}.DBD${offset}` : `DB${dbNum}.DBW${offset}`;
}

function buildScratchDbBlock(ctx: AwlExportContext): string | null {
  if (ctx.scratchDbNumber === null || ctx.scratchDbEntries.length === 0) return null;
  const fields = ctx.scratchDbEntries.map((e) => `  ${e.name} : ${e.type};`);
  return [
    `DATA_BLOCK DB ${ctx.scratchDbNumber}`,
    'TITLE = SCRATCH_DATA',
    'VERSION : 0.1',
    '  STRUCT',
    ...fields,
    '  END_STRUCT;',
    'BEGIN',
    'END_DATA_BLOCK',
  ].join(CRLF);
}

/** Big-endian low 16-bit word address of a 32-bit DBx.DBDy or MD y operand. */
function lowWordOfDword(formatted: string): string {
  const dbMatch = /^DB(\d+)\.DBD(\d+)$/.exec(formatted);
  if (dbMatch) {
    return `DB${dbMatch[1]}.DBW${parseInt(dbMatch[2], 10) + 2}`;
  }
  const mMatch = /^MD (\d+)$/.exec(formatted);
  if (mMatch) {
    return `MW ${parseInt(mMatch[1], 10) + 2}`;
  }
  return formatted;
}

/** Persistent scratch M bit (TIA: L temps are not tag-occupied in OB1). */
function allocateScratchBit(ctx: AwlExportContext): string {
  const idx = ctx.nextScratchBit++;
  return `M ${5000 + Math.floor(idx / 8)}.${idx % 8}`;
}
function allocateScratchMd(ctx: AwlExportContext, dataType: 'REAL' | 'DINT' = 'REAL'): string {
  if (ctx.target === 'classic') {
    return allocateScratchDbField(ctx, dataType);
  }
  const addr = `MD ${6000 + ctx.nextScratchMd * 4}`;
  ctx.nextScratchMd += 1;
  return addr;
}
function allocateScratchMw(ctx: AwlExportContext, dataType: 'INT' | 'WORD' = 'INT'): string {
  if (ctx.target === 'classic') {
    return allocateScratchDbField(ctx, dataType);
  }
  const addr = `MW ${7000 + ctx.nextScratchMw * 2}`;
  ctx.nextScratchMw += 1;
  return addr;
}

/**
 * Allocates the next unused local temp bit in the current network.
 * In classic OB1, bytes 0..19 hold OB1_EV_CLASS..OB1_DATE_TIME, so compiler
 * temp bits start at byte 20 (L 20.0, L 20.1, ...) matching STEP 7 LAD.
 */
function allocateNetworkTempBit(ctx: AwlExportContext): string {
  if (ctx.target === 'tia') return allocateScratchBit(ctx);
  const idx = ctx.nextTempBitIndex;
  ctx.nextTempBitIndex += 1;
  const byte = 20 + Math.floor(idx / 8);
  const bit = idx % 8;
  return `L ${byte}.${bit}`;
}

/** True for 16-bit word operands (MW/IW/QW/PIW/PQW/LW). */
function isWordOperand(formatted: string): boolean {
  return /^([IQML]W|PIW|PQW) \d+$/.test(formatted);
}
/** True for 32-bit dword operands (MD/ID/QD/PID/PQD/LD). */
function isDwordOperand(formatted: string): boolean {
  return /^([IQML]D|PID|PQD) \d+$/.test(formatted);
}
/** Load operand as REAL into ACCU1 (converts INT words, passes MD/literals). */
function loadRealLines(formatted: string): string[] {
  if (isWordOperand(formatted)) return [`L ${formatted};`, 'ITD;', 'DTR;'];
  return [`L ${formatted};`];
}
/** Store ACCU1 REAL to operand (RND for word destinations). */
function storeRealLines(formatted: string): string[] {
  if (isWordOperand(formatted)) return ['RND;', `T ${formatted};`];
  return [`T ${formatted};`];
}
function fmtReal(v: number): string {
  const n = Number.isFinite(v) ? v : 0;
  const t = String(parseFloat(n.toFixed(6)));
  return t.includes('.') || t.includes('e') ? t : `${t}.0`;
}
/** Clamp REAL in scratch MD to [lo, hi] (plain STL, no library block). */
function clampRealLines(scratchMd: string, lo: number, hi: number, ctx: AwlExportContext): string[] {
  const a = allocateInternalLabel(ctx);
  const b = allocateInternalLabel(ctx);
  const c = allocateInternalLabel(ctx);
  const d = allocateInternalLabel(ctx);
  return [
    `A(;`,
    `L ${scratchMd};`,
    `L ${fmtReal(hi)};`,
    '>R;',
    ');',
    `JC ${a};`,
    `JU ${b};`,
    `${a}: L ${fmtReal(hi)};`,
    `T ${scratchMd};`,
    `${b}: NOP 0;`,
    `A(;`,
    `L ${scratchMd};`,
    `L ${fmtReal(lo)};`,
    '<R;',
    ');',
    `JC ${c};`,
    `JU ${d};`,
    `${c}: L ${fmtReal(lo)};`,
    `T ${scratchMd};`,
    `${d}: NOP 0;`,
  ];
}


// ---------------------------------------------------------------------------
// Classic (SIMATIC Manager) LAD-displayable analog forms.
//
// Plain STL arithmetic inside an EN/ENO wrapper (the TIA dialect form) makes
// SIMATIC Manager show the whole network as STL. For the classic target the
// analog pieces therefore use standard library-style box calls
// (FC 105 SCALE, FC 106 UNSCALE, FC 22 LIMIT, FB 41 CONT_C) or a series
// chain of standard LAD boxes (convert / arithmetic / ROUND), which the
// LAD editor can display. The library-style blocks are defined in the
// exported source itself (see generateOb1Awl header comment) so the source
// compiles even when the project has no library blocks copied in.
// ---------------------------------------------------------------------------

const FC105_DEFINITION = [
  'FUNCTION FC 105 : WORD',
  'TITLE = SCALE',
  'VERSION : 0.1',
  'VAR_INPUT',
  'IN : INT;',
  'HI_LIM : REAL;',
  'LO_LIM : REAL;',
  'BIPOLAR : BOOL;',
  'END_VAR',
  'VAR_OUTPUT',
  'OUT : REAL;',
  'END_VAR',
  'VAR_TEMP',
  'RAW_LO : REAL;',
  'RAW_SPAN : REAL;',
  'RESULT : REAL;',
  'END_VAR',
  'BEGIN',
  'NETWORK',
  'TITLE =',
  'L W#16#0000;',
  'T #RET_VAL;',
  'A(;',
  'L #HI_LIM;',
  'L #LO_LIM;',
  '==R;',
  ');',
  'JCN SCL1;',
  'L #LO_LIM;',
  'T #OUT;',
  'L W#16#0008;',
  'T #RET_VAL;',
  'CLR;',
  'SAVE;',
  'JU SCL9;',
  'SCL1: NOP 0;',
  'L 0.0;',
  'T #RAW_LO;',
  'L 27648.0;',
  'T #RAW_SPAN;',
  'A #BIPOLAR;',
  'JCN SCL2;',
  'L -27648.0;',
  'T #RAW_LO;',
  'L 55296.0;',
  'T #RAW_SPAN;',
  'SCL2: NOP 0;',
  'L #IN;',
  'ITD;',
  'DTR;',
  'L #RAW_LO;',
  '-R;',
  'L #RAW_SPAN;',
  '/R;',
  'L #HI_LIM;',
  'L #LO_LIM;',
  '-R;',
  '*R;',
  'L #LO_LIM;',
  '+R;',
  'T #RESULT;',
  'A(;',
  'L #RESULT;',
  'L #HI_LIM;',
  '>R;',
  ');',
  'JCN SCL3;',
  'L #HI_LIM;',
  'T #RESULT;',
  'L W#16#0008;',
  'T #RET_VAL;',
  'SCL3: NOP 0;',
  'A(;',
  'L #RESULT;',
  'L #LO_LIM;',
  '<R;',
  ');',
  'JCN SCL4;',
  'L #LO_LIM;',
  'T #RESULT;',
  'L W#16#0008;',
  'T #RET_VAL;',
  'SCL4: NOP 0;',
  'L #RESULT;',
  'T #OUT;',
  'SET;',
  'SAVE;',
  'SCL9: NOP 0;',
  'END_FUNCTION',
].join(CRLF);

const FC106_DEFINITION = [
  'FUNCTION FC 106 : WORD',
  'TITLE = UNSCALE',
  'VERSION : 0.1',
  'VAR_INPUT',
  'IN : REAL;',
  'HI_LIM : REAL;',
  'LO_LIM : REAL;',
  'BIPOLAR : BOOL;',
  'END_VAR',
  'VAR_OUTPUT',
  'OUT : INT;',
  'END_VAR',
  'VAR_TEMP',
  'RAW_LO : REAL;',
  'RAW_SPAN : REAL;',
  'RESULT : REAL;',
  'END_VAR',
  'BEGIN',
  'NETWORK',
  'TITLE =',
  'L W#16#0000;',
  'T #RET_VAL;',
  'A(;',
  'L #HI_LIM;',
  'L #LO_LIM;',
  '==R;',
  ');',
  'JCN UNS1;',
  'L 0;',
  'T #OUT;',
  'L W#16#0008;',
  'T #RET_VAL;',
  'CLR;',
  'SAVE;',
  'JU UNS9;',
  'UNS1: NOP 0;',
  'L 0.0;',
  'T #RAW_LO;',
  'L 27648.0;',
  'T #RAW_SPAN;',
  'A #BIPOLAR;',
  'JCN UNS2;',
  'L -27648.0;',
  'T #RAW_LO;',
  'L 55296.0;',
  'T #RAW_SPAN;',
  'UNS2: NOP 0;',
  'L #IN;',
  'L #LO_LIM;',
  '-R;',
  'L #HI_LIM;',
  'L #LO_LIM;',
  '-R;',
  '/R;',
  'L #RAW_SPAN;',
  '*R;',
  'L #RAW_LO;',
  '+R;',
  'T #RESULT;',
  'A(;',
  'L #RESULT;',
  'L 27648.0;',
  '>R;',
  ');',
  'JCN UNS3;',
  'L 27648.0;',
  'T #RESULT;',
  'L W#16#0008;',
  'T #RET_VAL;',
  'UNS3: NOP 0;',
  'A(;',
  'L #RESULT;',
  'L #RAW_LO;',
  '<R;',
  ');',
  'JCN UNS4;',
  'L #RAW_LO;',
  'T #RESULT;',
  'L W#16#0008;',
  'T #RET_VAL;',
  'UNS4: NOP 0;',
  'L #RESULT;',
  'RND;',
  'T #OUT;',
  'SET;',
  'SAVE;',
  'UNS9: NOP 0;',
  'END_FUNCTION',
].join(CRLF);

const FC22_DEFINITION = [
  'FUNCTION FC 22 : INT',
  'TITLE = LIMIT',
  'VERSION : 0.1',
  'VAR_INPUT',
  'MN : INT;',
  'IN : INT;',
  'MX : INT;',
  'END_VAR',
  'BEGIN',
  'NETWORK',
  'TITLE =',
  'L #IN;',
  'T #RET_VAL;',
  'A(;',
  'L #IN;',
  'L #MN;',
  '<I;',
  ');',
  'JCN LIM1;',
  'L #MN;',
  'T #RET_VAL;',
  'LIM1: NOP 0;',
  'A(;',
  'L #IN;',
  'L #MX;',
  '>I;',
  ');',
  'JCN LIM2;',
  'L #MX;',
  'T #RET_VAL;',
  'LIM2: NOP 0;',
  'SET;',
  'SAVE;',
  'END_FUNCTION',
].join(CRLF);

const FB41_DEFINITION = [
  'FUNCTION_BLOCK FB 41',
  'TITLE = CONT_C',
  'VERSION : 0.1',
  'VAR_INPUT',
  'COM_RST : BOOL;',
  'MAN_ON : BOOL;',
  'PVPER_ON : BOOL;',
  'P_SEL : BOOL;',
  'I_SEL : BOOL;',
  'INT_HOLD : BOOL;',
  'I_ITL_ON : BOOL;',
  'D_SEL : BOOL;',
  'CYCLE : TIME;',
  'SP_INT : REAL;',
  'PV_IN : REAL;',
  'PV_PER : INT;',
  'MAN : REAL;',
  'GAIN : REAL;',
  'TI : TIME;',
  'TD : TIME;',
  'TM_LAG : TIME;',
  'DEADB_W : REAL;',
  'LMN_HLM : REAL;',
  'LMN_LLM : REAL;',
  'PV_FAC : REAL;',
  'PV_OFF : REAL;',
  'LMN_FAC : REAL;',
  'LMN_OFF : REAL;',
  'I_ITLVAL : REAL;',
  'DISV : REAL;',
  'END_VAR',
  'VAR_OUTPUT',
  'LMN : REAL;',
  'LMN_PER : INT;',
  'QLMN_HLM : BOOL;',
  'QLMN_LLM : BOOL;',
  'LMN_P : REAL;',
  'LMN_I : REAL;',
  'LMN_D : REAL;',
  'PV : REAL;',
  'ER : REAL;',
  'END_VAR',
  'VAR',
  'INTEGRAL : REAL;',
  'PREV_PV : REAL;',
  'END_VAR',
  'VAR_TEMP',
  'CYCLE_S : REAL;',
  'TI_S : REAL;',
  'TD_S : REAL;',
  'ERR : REAL;',
  'OUT_V : REAL;',
  'END_VAR',
  'BEGIN',
  'NETWORK',
  'TITLE =',
  'L #PV_IN;',
  'L #PV_FAC;',
  '*R;',
  'L #PV_OFF;',
  '+R;',
  'T #PV;',
  'A #PVPER_ON;',
  'JCN PID1;',
  'L #PV_PER;',
  'ITD;',
  'DTR;',
  'L 27648.0;',
  '/R;',
  'L 100.0;',
  '*R;',
  'T #PV;',
  'PID1: NOP 0;',
  'L #SP_INT;',
  'L #PV;',
  '-R;',
  'T #ERR;',
  'T #ER;',
  'L #CYCLE;',
  'DTR;',
  'L 1000.0;',
  '/R;',
  'T #CYCLE_S;',
  'A(;',
  'L #CYCLE_S;',
  'L 0.0;',
  '<=R;',
  ');',
  'JCN PID2;',
  'L 0.1;',
  'T #CYCLE_S;',
  'PID2: NOP 0;',
  'L #TI;',
  'DTR;',
  'L 1000.0;',
  '/R;',
  'T #TI_S;',
  'L #TD;',
  'DTR;',
  'L 1000.0;',
  '/R;',
  'T #TD_S;',
  'A #COM_RST;',
  'O #I_ITL_ON;',
  'JCN PID3;',
  'L #I_ITLVAL;',
  'T #INTEGRAL;',
  'PID3: NOP 0;',
  'L 0.0;',
  'T #LMN_P;',
  'A #P_SEL;',
  'JCN PID4;',
  'L #GAIN;',
  'L #ERR;',
  '*R;',
  'T #LMN_P;',
  'PID4: NOP 0;',
  'A #I_SEL;',
  'AN #INT_HOLD;',
  'A(;',
  'L #TI_S;',
  'L 0.0;',
  '>R;',
  ');',
  'JCN PID5;',
  'L #GAIN;',
  'L #CYCLE_S;',
  '*R;',
  'L #TI_S;',
  '/R;',
  'L #ERR;',
  '*R;',
  'L #INTEGRAL;',
  '+R;',
  'T #INTEGRAL;',
  'PID5: NOP 0;',
  'A(;',
  'L #INTEGRAL;',
  'L #LMN_HLM;',
  '>R;',
  ');',
  'JCN PID6;',
  'L #LMN_HLM;',
  'T #INTEGRAL;',
  'PID6: NOP 0;',
  'A(;',
  'L #INTEGRAL;',
  'L #LMN_LLM;',
  '<R;',
  ');',
  'JCN PID7;',
  'L #LMN_LLM;',
  'T #INTEGRAL;',
  'PID7: NOP 0;',
  'L #INTEGRAL;',
  'T #LMN_I;',
  'L 0.0;',
  'T #LMN_D;',
  'A #D_SEL;',
  'A(;',
  'L #TD_S;',
  'L 0.0;',
  '>R;',
  ');',
  'JCN PID8;',
  'L #PV;',
  'L #PREV_PV;',
  '-R;',
  'L #GAIN;',
  '*R;',
  'L #TD_S;',
  '*R;',
  'L #CYCLE_S;',
  '/R;',
  'NEGR;',
  'T #LMN_D;',
  'PID8: NOP 0;',
  'L #LMN_P;',
  'L #LMN_I;',
  '+R;',
  'L #LMN_D;',
  '+R;',
  'L #DISV;',
  '+R;',
  'T #OUT_V;',
  'A #MAN_ON;',
  'JCN PID9;',
  'L #MAN;',
  'T #OUT_V;',
  'PID9: NOP 0;',
  'A(;',
  'L #OUT_V;',
  'L #LMN_HLM;',
  '>=R;',
  ');',
  '= #QLMN_HLM;',
  'A(;',
  'L #OUT_V;',
  'L #LMN_LLM;',
  '<=R;',
  ');',
  '= #QLMN_LLM;',
  'A(;',
  'L #OUT_V;',
  'L #LMN_HLM;',
  '>R;',
  ');',
  'JCN PIDA;',
  'L #LMN_HLM;',
  'T #OUT_V;',
  'PIDA: NOP 0;',
  'A(;',
  'L #OUT_V;',
  'L #LMN_LLM;',
  '<R;',
  ');',
  'JCN PIDB;',
  'L #LMN_LLM;',
  'T #OUT_V;',
  'PIDB: NOP 0;',
  'L #OUT_V;',
  'L #LMN_FAC;',
  '*R;',
  'L #LMN_OFF;',
  '+R;',
  'T #LMN;',
  'L #LMN;',
  'L 100.0;',
  '/R;',
  'L 27648.0;',
  '*R;',
  'RND;',
  'T #LMN_PER;',
  'L #PV;',
  'T #PREV_PV;',
  'SET;',
  'SAVE;',
  'END_FUNCTION_BLOCK',
].join(CRLF);

const FB902_DEFINITION = [
  'FUNCTION_BLOCK FB 902',
  'TITLE = TOTALIZER',
  'VERSION : 0.1',
  'VAR_INPUT',
  'IN : REAL;',
  'RESET : BOOL;',
  'PER_SCAN : REAL;',
  'END_VAR',
  'VAR_OUTPUT',
  'OUT : REAL;',
  'END_VAR',
  'VAR',
  'TOTAL : REAL;',
  'END_VAR',
  'BEGIN',
  'NETWORK',
  'TITLE =',
  'A #RESET;',
  'JCN TOT1;',
  'L 0.0;',
  'T #TOTAL;',
  'TOT1: NOP 0;',
  'L #IN;',
  'L #PER_SCAN;',
  '*R;',
  'L #TOTAL;',
  '+R;',
  'T #TOTAL;',
  'T #OUT;',
  'SET;',
  'SAVE;',
  'END_FUNCTION_BLOCK',
].join(CRLF);

const FC900_DEFINITION = [
  'FUNCTION FC 900 : INT',
  'TITLE = DI_TO_I',
  'VERSION : 0.1',
  'VAR_INPUT',
  'IN : DINT;',
  'END_VAR',
  'BEGIN',
  'NETWORK',
  'TITLE =',
  'L #IN;',
  'T #RET_VAL;',
  'SET;',
  'SAVE;',
  'END_FUNCTION',
].join(CRLF);


// v56: single-box analog wrappers. Matin's real SIMATIC Manager check showed
// only single-CALL networks (LIMIT FC22, SHR_W, HYSTERESIS SR) display as LAD;
// chains of EN/ENO boxes with DB100.DBx scratch operands (SCALE/UNSCALE/
// FILTER/RAMP/PID/AVG/TOTALIZER) still displayed as STL. Each analog piece
// therefore becomes ONE FB call whose parameters are only the user's own
// INT operands and constants, exactly like the proven LIMIT network form.
// Conversions/state live inside the defined FB (its own body may be STL).
function fbWrapper(title: string, inputs: string[], outputs: string[], stat: string[], temp: string[], body: string[]): string {
  return [
    `FUNCTION_BLOCK FB ${title.split(' ')[0]}`,
    `TITLE = ${title.split(' ').slice(1).join(' ')}`,
    'VERSION : 0.1',
    ...(inputs.length ? ['VAR_INPUT', ...inputs, 'END_VAR'] : []),
    ...(outputs.length ? ['VAR_OUTPUT', ...outputs, 'END_VAR'] : []),
    ...(stat.length ? ['VAR', ...stat, 'END_VAR'] : []),
    ...(temp.length ? ['VAR_TEMP', ...temp, 'END_VAR'] : []),
    'BEGIN', 'NETWORK', 'TITLE =', ...body, 'SET;', 'SAVE;', 'END_FUNCTION_BLOCK',
  ].join(CRLF);
}

const FB901_DEFINITION = fbWrapper('901 SCALE_I',
  ['IN : INT;', 'HI_LIM : REAL;', 'LO_LIM : REAL;', 'BIPOLAR : BOOL;'],
  ['OUT : INT;'], [], ['RAW_LO : REAL;', 'RAW_SPAN : REAL;', 'RESULT : REAL;'],
  ['L 0.0;', 'T #RAW_LO;', 'L 27648.0;', 'T #RAW_SPAN;',
   'A #BIPOLAR;', 'JCN W91A;', 'L -27648.0;', 'T #RAW_LO;', 'L 55296.0;', 'T #RAW_SPAN;',
   'W91A: NOP 0;', 'L #IN;', 'ITD;', 'DTR;', 'L #RAW_LO;', '-R;', 'L #RAW_SPAN;', '/R;',
   'L #HI_LIM;', 'L #LO_LIM;', '-R;', '*R;', 'L #LO_LIM;', '+R;', 'T #RESULT;',
   'A(;', 'L #RESULT;', 'L #HI_LIM;', '>R;', ');', 'JCN W91B;', 'L #HI_LIM;', 'T #RESULT;',
   'W91B: NOP 0;', 'A(;', 'L #RESULT;', 'L #LO_LIM;', '<R;', ');', 'JCN W91C;',
   'L #LO_LIM;', 'T #RESULT;', 'W91C: NOP 0;', 'L #RESULT;', 'RND;', 'T #OUT;']);

const FB903_DEFINITION = fbWrapper('903 UNSCALE_I',
  ['IN : INT;', 'HI_LIM : REAL;', 'LO_LIM : REAL;', 'BIPOLAR : BOOL;'],
  ['OUT : INT;'], [], ['RAW_LO : REAL;', 'RAW_SPAN : REAL;', 'RESULT : REAL;'],
  ['L 0.0;', 'T #RAW_LO;', 'L 27648.0;', 'T #RAW_SPAN;',
   'A #BIPOLAR;', 'JCN W93A;', 'L -27648.0;', 'T #RAW_LO;', 'L 55296.0;', 'T #RAW_SPAN;',
   'W93A: NOP 0;', 'L #IN;', 'ITD;', 'DTR;', 'L #LO_LIM;', '-R;',
   'L #HI_LIM;', 'L #LO_LIM;', '-R;', '/R;', 'L #RAW_SPAN;', '*R;', 'L #RAW_LO;', '+R;', 'T #RESULT;',
   'A(;', 'L #RESULT;', 'L 27648.0;', '>R;', ');', 'JCN W93B;', 'L 27648.0;', 'T #RESULT;',
   'W93B: NOP 0;', 'A(;', 'L #RESULT;', 'L #RAW_LO;', '<R;', ');', 'JCN W93C;',
   'L #RAW_LO;', 'T #RESULT;', 'W93C: NOP 0;', 'L #RESULT;', 'RND;', 'T #OUT;']);

const FB904_DEFINITION = fbWrapper('904 FILTER_I',
  ['IN : INT;', 'ALPHA : REAL;'], ['OUT : INT;'], ['STATE : REAL;'], ['TMP : REAL;'],
  ['L #IN;', 'ITD;', 'DTR;', 'L #STATE;', '-R;', 'L #ALPHA;', '*R;', 'L #STATE;', '+R;',
   'T #STATE;', 'T #TMP;', 'L #TMP;', 'RND;', 'T #OUT;']);

const FB907_DEFINITION = fbWrapper('907 AVG_I',
  ['IN : INT;', 'ALPHA : REAL;'], ['OUT : INT;'], ['STATE : REAL;'], ['TMP : REAL;'],
  ['L #IN;', 'ITD;', 'DTR;', 'L #STATE;', '-R;', 'L #ALPHA;', '*R;', 'L #STATE;', '+R;',
   'T #STATE;', 'T #TMP;', 'L #TMP;', 'RND;', 'T #OUT;']);

const FB905_DEFINITION = fbWrapper('905 RAMP_I',
  ['IN : INT;', 'STEP_UP : REAL;', 'STEP_DOWN : REAL;'], ['OUT : INT;'],
  ['STATE : REAL;'], ['DIFF : REAL;', 'TMP : REAL;'],
  ['L #IN;', 'ITD;', 'DTR;', 'L #STATE;', '-R;', 'T #DIFF;',
   'A(;', 'L #DIFF;', 'L #STEP_UP;', '>R;', ');', 'JCN W95A;', 'L #STEP_UP;', 'T #DIFF;',
   'W95A: NOP 0;', 'A(;', 'L #DIFF;', 'L #STEP_DOWN;', '<R;', ');', 'JCN W95B;',
   'L #STEP_DOWN;', 'T #DIFF;', 'W95B: NOP 0;',
   'L #STATE;', 'L #DIFF;', '+R;', 'T #STATE;', 'T #TMP;', 'L #TMP;', 'RND;', 'T #OUT;']);

const FB906_DEFINITION = fbWrapper('906 PID_I',
  ['SP : INT;', 'PV : INT;', 'GAIN : REAL;', 'TI : TIME;', 'TD : TIME;',
   'LMN_HLM : REAL;', 'LMN_LLM : REAL;', 'MAN_ON : BOOL;', 'MAN : REAL;'],
  ['OUT : INT;'], ['INTEGRAL : REAL;', 'PREV_PV : REAL;'],
  ['ERR : REAL;', 'OUT_V : REAL;', 'TI_S : REAL;', 'TD_S : REAL;', 'PV_R : REAL;'],
  ['L #PV;', 'ITD;', 'DTR;', 'T #PV_R;',
   'L #SP;', 'ITD;', 'DTR;', 'L #PV_R;', '-R;', 'T #ERR;',
   'L #TI;', 'DTR;', 'L 1000.0;', '/R;', 'T #TI_S;',
   'L #TD;', 'DTR;', 'L 1000.0;', '/R;', 'T #TD_S;',
   'A(;', 'L #TI_S;', 'L 0.0;', '>R;', ');', 'JCN W96A;',
   'L #GAIN;', 'L 0.1;', '*R;', 'L #TI_S;', '/R;', 'L #ERR;', '*R;',
   'L #INTEGRAL;', '+R;', 'T #INTEGRAL;', 'W96A: NOP 0;',
   'A(;', 'L #INTEGRAL;', 'L #LMN_HLM;', '>R;', ');', 'JCN W96B;',
   'L #LMN_HLM;', 'T #INTEGRAL;', 'W96B: NOP 0;',
   'A(;', 'L #INTEGRAL;', 'L #LMN_LLM;', '<R;', ');', 'JCN W96C;',
   'L #LMN_LLM;', 'T #INTEGRAL;', 'W96C: NOP 0;',
   'L #ERR;', 'L #GAIN;', '*R;', 'L #INTEGRAL;', '+R;', 'T #OUT_V;',
   'A(;', 'L #TD_S;', 'L 0.0;', '>R;', ');', 'JCN W96D;',
   'L #PV_R;', 'L #PREV_PV;', '-R;', 'L #GAIN;', '*R;', 'L #TD_S;', '*R;',
   'L 0.1;', '/R;', 'NEGR;', 'L #OUT_V;', '+R;', 'T #OUT_V;', 'W96D: NOP 0;',
   'A #MAN_ON;', 'JCN W96E;', 'L #MAN;', 'T #OUT_V;', 'W96E: NOP 0;',
   'A(;', 'L #OUT_V;', 'L #LMN_HLM;', '>R;', ');', 'JCN W96F;',
   'L #LMN_HLM;', 'T #OUT_V;', 'W96F: NOP 0;',
   'A(;', 'L #OUT_V;', 'L #LMN_LLM;', '<R;', ');', 'JCN W96G;',
   'L #LMN_LLM;', 'T #OUT_V;', 'W96G: NOP 0;',
   'L #PV_R;', 'T #PREV_PV;', 'L #OUT_V;', 'RND;', 'T #OUT;']);

// v58: TOTALIZER uses a generated variant FB (see TOTALIZER case) - the
// former FB 908 wrapper carried a BOOL RESET pin and still displayed STL.

// v57: shift wrappers. Matin's SIMATIC Manager check: the native SHL_W /
// SHR_W EN/ENO box form (two-load accumulator form, then immediate
// L IN; SLW n; form) still displayed networks 58/59 as STL, while single
// FB-call networks (FILTER/RAMP/AVG/TOTALIZER) display as LAD boxes.
// SHL_W/SHR_W therefore become one FB call (IN/N/OUT, like FILTER's
// IN/ALPHA/OUT); the shift itself lives inside the defined FB body.
const FB916_DEFINITION = fbWrapper('916 SHL_I',
  ['IN : INT;', 'N : INT;'], ['OUT : INT;'], [], [],
  ['L #N;', 'L #IN;', 'SLW;', 'T #OUT;']);

const FB917_DEFINITION = fbWrapper('917 SHR_I',
  ['IN : INT;', 'N : INT;'], ['OUT : INT;'], [], [],
  ['L #N;', 'L #IN;', 'SRW;', 'T #OUT;']);

/** INT operand usable directly as an FB INT parameter (word or int literal). */
function intParamOperand(raw: string | undefined, fallback: string): string | null {
  const formatted = formatWordOrNumericOperand(raw, fallback);
  if (isWordOperand(formatted) || /^[+-]?\d+$/.test(formatted)) return formatted;
  return null;
}
/** INT destination usable directly as an FB INT output parameter. */
function intParamOutput(raw: string | undefined, fallback: string): string | null {
  const formatted = formatWordOrNumericOperand(raw, fallback);
  return isWordOperand(formatted) ? formatted : null;
}

function ensureLibraryBlock(ctx: AwlExportContext, key: string, definition: string): void {
  if (ctx.definedLibraryBlocks.has(key)) return;
  ctx.definedLibraryBlocks.add(key);
  ctx.libraryBlocks.push(definition);
}

/**
 * v57: generated wrapper FB variant with the piece parameters baked into
 * the FB body, so the call site is a minimal IN/OUT (or SP/PV/OUT) box
 * exactly like the proven FILTER/RAMP networks. Matin's check showed the
 * v56 SCALE/UNSCALE/PID calls still displayed as STL; those were the only
 * analog calls carrying a BOOL constant (BIPOLAR:= FALSE / MAN_ON:= FALSE)
 * and the widest pin lists, while every working analog call has only
 * INT operands + REAL constants. Baking the parameters in removes both
 * differences. Identical parameter sets share one generated FB.
 */
/** v59: baked S_CUD wrapper FB (pin logic + counter inside).
 * v62: interface is IN/OUT INT + Q BOOL like the working analog boxes. */
function ensureCudFb(ctx: AwlExportContext, key: string, body: string[]): number {
  const existing = ctx.cudFbByKey.get(key);
  if (existing !== undefined) return existing;
  while ([...ctx.variantFbByKey.values()].includes(ctx.nextCudFb)) ctx.nextCudFb += 1;
  const fbNum = ctx.nextCudFb;
  ctx.nextCudFb += 1;
  ctx.cudFbByKey.set(key, fbNum);
  ensureLibraryBlock(ctx, `CUD:${key}`, fbWrapper(`${fbNum} CUD_I`, ['IN : INT;'], ['OUT : INT;', 'Q : BOOL;'], [], [], body));
  return fbNum;
}

function ensureVariantFb(
  ctx: AwlExportContext,
  key: string,
  title: string,
  inputs: string[],
  outputs: string[],
  stat: string[],
  temp: string[],
  body: string[]
): number {
  const existing = ctx.variantFbByKey.get(key);
  if (existing !== undefined) return existing;
  while ([...ctx.cudFbByKey.values()].includes(ctx.nextVariantFb)) ctx.nextVariantFb += 1;
  const fbNum = ctx.nextVariantFb;
  ctx.nextVariantFb += 1;
  ctx.variantFbByKey.set(key, fbNum);
  ensureLibraryBlock(ctx, `VAR:${key}`, fbWrapper(`${fbNum} ${title}`, inputs, outputs, stat, temp, body));
  return fbNum;
}

/**
 * Converts a 32-bit DINT field to a 16-bit INT destination without reading an
 * undeclared sub-word offset (e.g. DB100.DBW10 inside D_8 : DINT).
 */
function dintToIntBoxes(
  dintOperand: string,
  destIntOperand: string,
  ctx: AwlExportContext
): string[][] {
  if (ctx.target === 'classic') {
    ensureLibraryBlock(ctx, 'FC900', FC900_DEFINITION);
    return [
      formatBoxCall('FC 900', [
        ['IN', dintOperand],
        ['RET_VAL', destIntOperand],
      ]),
    ];
  }
  return [[`L ${lowWordOfDword(dintOperand)};`, `T ${destIntOperand};`]];
}

/** Reserves an instance DB for a library-style FB (FB 41 / FB 902). */
function allocateFbInstanceDb(fbLabel: string, ctx: AwlExportContext): number {
  const dbNum = takeNextFreeDbNumber(ctx);
  ctx.instanceDbBlocks.push(
    [`DATA_BLOCK DB ${dbNum}`, fbLabel, 'BEGIN', 'END_DATA_BLOCK'].join(CRLF)
  );
  return dbNum;
}

/**
 * Instance DB from a separate range (DB 200+) so adding shift-wrapper
 * calls does not renumber the analog instance DBs (DB 106+) that already
 * display correctly in the user's project.
 */
function allocateFbInstanceDbFrom(fbLabel: string, ctx: AwlExportContext, start: number): number {
  let dbNum = start;
  while (ctx.usedDbNumbers.has(dbNum) || dbNum === ctx.scratchDbNumber) {
    dbNum += 1;
  }
  ctx.usedDbNumbers.add(dbNum);
  ctx.instanceDbBlocks.push(
    [`DATA_BLOCK DB ${dbNum}`, fbLabel, 'BEGIN', 'END_DATA_BLOCK'].join(CRLF)
  );
  return dbNum;
}

function bodyUsesOverflowCheck(body: string[]): boolean {
  return body.some((line) =>
    /^(?:\+I|-I|\*I|\/I|\+R|-R|\*R|\/R|RND|NEGI|ITB);$/.test(line.trim())
  );
}

/**
 * Emits a series chain of LAD boxes: each body is wrapped in the EN/ENO
 * JNB/BR scaffold, ENO of one box feeding EN of the next, so SIMATIC
 * Manager displays the network as boxes in series instead of STL.
 */
function emitBoxChain(
  bodies: string[][],
  hasPrecedingRungLogic: boolean,
  isAtNetworkEnd: boolean,
  ctx: AwlExportContext
): string[] {
  const lines: string[] = [];
  bodies.forEach((body, idx) => {
    const preceding = idx === 0 ? hasPrecedingRungLogic : true;
    const atEnd = isAtNetworkEnd && idx === bodies.length - 1;
    if (body[0]?.startsWith('CALL ')) {
      // Conditional block call: JNB guards the CALL and ENO is the BR bit
      // the called block leaves behind (no SET/SAVE/CLR scaffold).
      const label = allocateInternalLabel(ctx);
      if (!preceding) lines.push('SET;');
      lines.push(`JNB ${label};`);
      lines.push(...body);
      lines.push(atEnd ? `${label}: NOP 0;` : `${label}: A BR;`);
    } else {
      lines.push(...emitEnEnoBox(body, bodyUsesOverflowCheck(body), preceding, atEnd, ctx));
    }
  });
  return lines;
}

/** Operand guaranteed INT word (MW/PIW/... or int literal); converts MD/REAL via ROUND (DINT) + DI_TO_I (FC 900). */
function ensureIntOperand(
  raw: string | undefined,
  fallback: string,
  ctx: AwlExportContext
): { operand: string; preBoxes: string[][] } {
  const formatted = formatWordOrNumericOperand(raw, fallback);
  if (isWordOperand(formatted) || /^[+-]?\d+$/.test(formatted)) {
    return { operand: formatted, preBoxes: [] };
  }
  const dint = allocateScratchMd(ctx, 'DINT');
  if (ctx.target === 'classic') {
    const intScratch = allocateScratchMw(ctx, 'INT');
    return {
      operand: intScratch,
      preBoxes: [
        [`L ${formatted};`, 'RND;', `T ${dint};`],
        ...dintToIntBoxes(dint, intScratch, ctx),
      ],
    };
  }
  return {
    operand: lowWordOfDword(dint),
    preBoxes: [[`L ${formatted};`, 'RND;', `T ${dint};`]],
  };
}

/** Operand guaranteed REAL (MD or real literal); converts INT word via I_DI + DI_R boxes. */
function ensureRealOperand(
  raw: string | undefined,
  fallback: string,
  ctx: AwlExportContext
): { operand: string; preBoxes: string[][] } {
  const formatted = formatWordOrNumericOperand(raw, fallback, true);
  if (!isWordOperand(formatted)) {
    return { operand: formatted, preBoxes: [] };
  }
  const tmpD = allocateScratchMd(ctx, 'DINT');
  const real = allocateScratchMd(ctx, 'REAL');
  return {
    operand: real,
    preBoxes: [
      [`L ${formatted};`, 'ITD;', `T ${tmpD};`],
      [`L ${tmpD};`, 'DTR;', `T ${real};`],
    ],
  };
}

/** Output guaranteed REAL destination; word destinations get ROUND (REAL->DINT) + DI_TO_I (FC 900, DINT->INT). */
function ensureRealOutput(
  raw: string | undefined,
  fallback: string,
  ctx: AwlExportContext,
  existingRealSource?: string
): { operand: string; postBoxes: string[][] } {
  const formatted = formatWordOrNumericOperand(raw, fallback, true);
  if (isDwordOperand(formatted)) {
    return { operand: formatted, postBoxes: [] };
  }
  if (isWordOperand(formatted)) {
    const real = existingRealSource || allocateScratchMd(ctx, 'REAL');
    const dint = allocateScratchMd(ctx, 'DINT');
    return {
      operand: real,
      postBoxes: [
        [`L ${real};`, 'RND;', `T ${dint};`],
        ...dintToIntBoxes(dint, formatted, ctx),
      ],
    };
  }
  return { operand: existingRealSource || allocateScratchMd(ctx, 'REAL'), postBoxes: [] };
}

/** Output guaranteed INT word destination; MD destinations get an I_DI post box. */
function ensureIntOutput(
  raw: string | undefined,
  fallback: string,
  ctx: AwlExportContext
): { operand: string; postBoxes: string[][] } {
  const formatted = formatWordOrNumericOperand(raw, fallback);
  if (isWordOperand(formatted)) {
    return { operand: formatted, postBoxes: [] };
  }
  const scratch = allocateScratchMw(ctx, 'INT');
  if (isDwordOperand(formatted)) {
    return { operand: scratch, postBoxes: [[`L ${scratch};`, 'ITD;', `T ${formatted};`]] };
  }
  return { operand: scratch, postBoxes: [] };
}

/** Multiline CALL statement in the form the LAD editor generates for a box. */
function formatBoxCall(
  callee: string,
  entries: ReadonlyArray<readonly [string, string]>
): string[] {
  const lines = [`CALL ${callee} (`];
  entries.forEach(([name, val], idx) => {
    const suffix = idx === entries.length - 1 ? ');' : ',';
    lines.push(`${name}:= ${val}${suffix}`);
  });
  return lines;
}

/**
 * Builds an IEC SFB CALL statement, guaranteeing that no parameter assignment
 * is ever emitted with an empty right-hand side.
 */
function formatIecCall(
  elType: string,
  dbNum: number,
  ctx: AwlExportContext,
  entries: ReadonlyArray<readonly [string, string | undefined]>
): string {
  const params: string[] = [];
  for (const [name, rawVal] of entries) {
    const val = (rawVal || '').trim();
    if (val) {
      params.push(`${name}:= ${val}`);
    }
  }
  if (ctx.target === 'tia') {
    return `CALL "${elType}", "${iecInstanceDbName(elType, dbNum)}" (${params.join(', ')});`;
  }
  return `CALL SFB ${IEC_SFB_NUMBER[elType]}, DB ${dbNum} (${params.join(', ')});`;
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
    enableContactLine?: string;
  }
): string[] {
  const {
    isOrFirst = false,
    hasPrecedingRungLogic,
    isTopLevelFirst,
    isAtNetworkEnd,
    depth,
    terminalCoilAddr,
    enableContactLine,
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
      // P contact: FP on the edge memory directly after the preceding
      // logic (the element address IS the edge memory, not a contact).
      const edgeBit = resolveEdgeBit(el, ctx);
      return [`FP ${edgeBit};`];
    }

    case 'N': {
      const edgeBit = resolveEdgeBit(el, ctx);
      return [`FN ${edgeBit};`];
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
      const dbNum = allocateIecInstanceDb(el.type, ctx);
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
      // SFB 3/4/5 has no Reset pin: the app reset pin is wired as an
      // AND-NOT contact in series with the IN logic, which is exactly
      // how a LAD user resets an IEC timer and stays LAD-displayable.
      const resetPin = emitPinLogic(el.pinRRow, el.pin2, false, false, ctx, depth + 1);
      let inTempBit: string | undefined;
      if (inPin.hasLogic || resetPin.hasLogic) {
        inTempBit = allocateNetworkTempBit(ctx);
        const singleResetContact =
          el.pinRRow && el.pinRRow.length === 1 && isSimpleBitContact(el.pinRRow[0])
            ? el.pinRRow[0]
            : !el.pinRRow && el.pin2?.address
              ? null
              : undefined;
        if (resetPin.hasLogic && singleResetContact === undefined) {
          // Complex reset logic: materialize it first, then AND-NOT it.
          const resetTempBit = allocateNetworkTempBit(ctx);
          lines.push(...resetPin.lines);
          lines.push(`= ${resetTempBit};`);
          lines.push(...inPin.lines);
          if (!inPin.hasLogic) lines.push('SET;');
          lines.push(`AN ${resetTempBit};`);
        } else {
          lines.push(...inPin.lines);
          if (!inPin.hasLogic) lines.push('SET;');
          if (singleResetContact) {
            const op = singleResetContact.type === 'NC' ? 'A' : 'AN';
            lines.push(`${op} ${formatAwlAddress(singleResetContact.address)};`);
          } else if (resetPin.hasLogic && el.pin2?.address) {
            const op = el.pin2.contactType === 'NC' ? 'A' : 'AN';
            lines.push(`${op} ${formatAwlAddress(el.pin2.address)};`);
          }
        }
        lines.push(`= ${inTempBit};`);
      } else {
        lines.push('NOP 0;');
      }

      const outInfo = classifyIecOutOperand(el.out);
      const connectedQAddr = outInfo.qAddr || terminalCoilAddr;
      const qParamAddr = connectedQAddr || allocateNetworkTempBit(ctx);
      if (isAtNetworkEnd && !connectedQAddr) {
        flagCurrentNetworkStl(ctx);
      }

      // ET is TIME (32-bit ms): a word destination needs a DINT scratch + low-word transfer.
      const etScratch =
        outInfo.valueAddr && isWordOperand(outInfo.valueAddr)
          ? allocateScratchMd(ctx, 'DINT')
          : undefined;
      lines.push('BLD 103;');
      lines.push(
        formatIecCall(el.type, dbNum, ctx, [
          ['IN', inTempBit],
          ['PT', pt],
          ['Q', qParamAddr],
          ['ET', etScratch || outInfo.valueAddr],
        ])
      );
      if (etScratch && outInfo.valueAddr) {
        lines.push(`L ${lowWordOfDword(etScratch)};`, `T ${outInfo.valueAddr};`);
      }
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
      if (ctx.target === 'classic') {
        // v59: S_CUD still displayed as STL in Matin's SIMATIC Manager in
        // every native form tried: BLD 101 after CU only (v55), after CU
        // and CD (v56), separate coil rungs (v57), and the full box form
        // with CV/CV_BCD wired (v58). The only networks that reliably
        // display are single FB-call boxes (FILTER/RAMP/SCALE variants).
        // So S_CUD becomes one baked wrapper FB call (FB 918+): the pin
        // logic and the real counter (CU/CD/S/R on C n, CV/CV_BCD to
        // DB100 scratch) live inside the defined FB body, and the OB1
        // network is just the proven single-box call shape (see v60 note).
        const cuPinC = emitPinLogic(el.pinInRow, undefined, true, false, ctx, depth + 1);
        const cdPinC = emitPinLogic(el.pinCDRow, el.pinCD, false, false, ctx, depth + 1);
        const sPinC = emitPinLogic(el.pinSRow, el.pinS, false, false, ctx, depth + 1);
        const rPinC = emitPinLogic(el.pinRRow, el.pin2, false, false, ctx, depth + 1);
        const cvScratch = allocateScratchMw(ctx, 'WORD');
        const cvBcdScratch = allocateScratchMw(ctx, 'WORD');
        const bodyC: string[] = [
          ...(cuPinC.hasLogic ? [...cuPinC.lines, `CU ${cAddr};`] : []),
          ...(cdPinC.hasLogic ? [...cdPinC.lines, `CD ${cAddr};`] : []),
          ...(sPinC.hasLogic ? [...sPinC.lines, `L C#${pv};`, `S ${cAddr};`] : []),
          ...(rPinC.hasLogic ? [...rPinC.lines, `R ${cAddr};`] : []),
          `L ${cAddr};`, `T ${cvScratch};`, 'T #OUT;', `LC ${cAddr};`, `T ${cvBcdScratch};`,
          `A ${cAddr};`, '= #Q;',
        ];
        const fbNumC = ensureCudFb(ctx, bodyC.join('|'), bodyC);
        const dbNumC = allocateFbInstanceDbFrom(`FB ${fbNumC}`, ctx, 202);
        // v60: Matin's screenshots show v59 net30/net68 still STL. Their
        // only common difference from every working network is a DB100.DBX
        // bit operand in OB1 (net30 Q scratch + contact, net68 reset coil);
        // working calls use I/Q/M/MW/PIW/PQW operands (DB100.DBW as an SFB
        // CV parameter displays fine). So Q binds directly to the terminal
        // coil (or a free M bit) in a multiline box call, exactly like the
        // working analog calls, with no DBX contact rung after it.
        // v61: v60 net30 still STL (Matin screenshot). It was the only
        // box network starting with SET (no EN contact) and ending in
        // '_001: NOP 0;' with no coil rung -- the same trailing-NOP shape
        // that forced STL on label networks (v48). Every working box
        // network is contact/JNB/CALL/'A BR'/coil. So mirror that shape
        // exactly: an NC contact on a never-written free M bit keeps EN
        // permanently on (counter runs every scan), Q lands on a free M
        // bit, and a normal contact+coil rung drives the terminal coil.
        // v62: v61 net30 STILL STL (Matin screenshot). Remaining diffs
        // from every working box network (58-68): (1) no 'A BR' ENO rung
        // after the CALL -- working networks all end label/'A BR'/coil;
        // (2) the call had a single BOOL output parameter and the FB no
        // VAR_INPUT -- working FBs take INT IN and give INT OUT. So the
        // wrapper now has IN/OUT INT + Q BOOL (IN unused constant, OUT =
        // counter value to the DB100 CV scratch), Q binds directly to
        // the terminal coil like the IEC SFB Q:=Q nets 25-27/34-35, and
        // the ENO rung 'A BR' drives a dummy free-M coil, exactly the
        // analog shape. Series continuation keeps Q on a free M bit and
        // appends its contact after the ENO rung.
        const qTarget = terminalCoilAddr ?? allocateFreeMBit(ctx);
        const labelC = allocateInternalLabel(ctx);
        const main: string[] = [];
        if (!hasPrecedingRungLogic) main.push(`AN ${allocateFreeMBit(ctx)};`);
        main.push(`JNB ${labelC};`);
        main.push(...formatBoxCall(`FB ${fbNumC}, DB ${dbNumC}`, [
          ['IN', '0'],
          ['OUT', cvScratch],
          ['Q', qTarget],
        ]));
        main.push(`${labelC}: A BR;`);
        main.push(`= ${allocateFreeMBit(ctx)};`);
        if (!terminalCoilAddr && !isAtNetworkEnd) {
          main.push(`A ${qTarget};`);
        }
        return main;
      }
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

      const cdPin = emitPinLogic(el.pinCDRow, el.pinCD, false, false, ctx, depth + 1);
      if (cdPin.hasLogic) {
        lines.push(...cdPin.lines);
        lines.push(`CD ${cAddr};`);
      } else {
        lines.push('NOP 0;');
      }
      // v56: S_CUD has two count pins; each count segment carries the
      // BLD 101 box marker (S_CU/S_CD display with it after their one pin,
      // S_CUD still showed STL with the marker only after CU).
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
      const dbNum = allocateIecInstanceDb(el.type, ctx);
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
        lines.push('BLD 103;');
      } else {
        lines.push('NOP 0;');
      }

      const secondPinRow = isCtu
        ? el.pinRRow
        : el.pinRRow && el.pinRRow.length > 0
          ? el.pinRRow
          : el.pinSRow;
      const secondPinCfg = isCtu ? el.pin2 : el.pin2 || el.pinS;
      const secondPin = emitPinLogic(secondPinRow, secondPinCfg, false, false, ctx, depth + 1);
      let secondTempBit: string | undefined;
      if (secondPin.hasLogic) {
        secondTempBit = allocateNetworkTempBit(ctx);
        lines.push(...secondPin.lines);
        lines.push(`= ${secondTempBit};`);
        lines.push('BLD 103;');
      } else if (!countTempBit) {
        lines.push('NOP 0;');
      }

      const outInfo = classifyIecOutOperand(el.out);
      const connectedQAddr = outInfo.qAddr || terminalCoilAddr;
      const qParamAddr = connectedQAddr || allocateNetworkTempBit(ctx);
      if (isAtNetworkEnd && !connectedQAddr) {
        flagCurrentNetworkStl(ctx);
      }

      // CV is INT: a dword destination needs an INT scratch + sign-extend transfer.
      const cvScratch =
        outInfo.valueAddr && isDwordOperand(outInfo.valueAddr)
          ? allocateScratchMw(ctx, 'INT')
          : ctx.target === 'classic' && !outInfo.valueAddr
            ? // v56: wire CV explicitly like a placed LAD box (CTD with an
              // unconnected CV still displayed as STL in Matin's check).
              allocateScratchMw(ctx, 'INT')
            : undefined;
      if (!countTempBit && !secondTempBit) {
        lines.push('BLD 103;');
      }
      lines.push(
        formatIecCall(el.type, dbNum, ctx, [
          [isCtu ? 'CU' : 'CD', countTempBit],
          [isCtu ? 'R' : ctx.target === 'classic' ? 'LOAD' : 'LD', secondTempBit], // classic SFB1 pin is LOAD, TIA is LD
          ['PV', pv],
          ['Q', qParamAddr],
          ['CV', cvScratch || outInfo.valueAddr],
        ])
      );
      if (cvScratch && outInfo.valueAddr) {
        lines.push(`L ${cvScratch};`, 'ITD;', `T ${outInfo.valueAddr};`);
      }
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
      if (useReal) {
        return ['A(;', ...loadRealLines(in1), ...loadRealLines(in2), `${cmpOp}R;`, ');'];
      }
      return ['A(;', `L ${in1};`, `L ${in2};`, `${cmpOp}I;`, ');'];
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
        [...loadRealLines(in1), ...loadRealLines(in2), `${op};`, ...storeRealLines(out)],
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
      const body =
        isWordOperand(in1) && isDwordOperand(out)
          ? [`L ${in1};`, 'ITD;', `T ${out};`]
          : [`L ${in1};`, `T ${out};`];
      return emitEnEnoBox(body, false, hasPrecedingRungLogic, isAtNetworkEnd, ctx);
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
      if (ctx.target === 'classic') {
        // v57: single FB-call box (FB 916 SHL_I / FB 917 SHR_I, IN/N/OUT).
        // Both native EN/ENO shift forms displayed as STL in Matin's
        // SIMATIC Manager (networks 58/59); single-CALL networks display.
        const wrapInS = intParamOperand(el.in1, 'MW 0');
        const wrapOutS = intParamOutput(el.out, 'MW 2');
        const wrapN = intParamOperand(el.in2, '1');
        if (wrapInS && wrapOutS && wrapN) {
          const isShl = el.type === 'SHL_W';
          ensureLibraryBlock(ctx, isShl ? 'FB916' : 'FB917', isShl ? FB916_DEFINITION : FB917_DEFINITION);
          const dbNum = allocateFbInstanceDbFrom(isShl ? 'FB 916' : 'FB 917', ctx, 200);
          return emitBoxChain(
            [formatBoxCall(`${isShl ? 'FB 916' : 'FB 917'}, DB ${dbNum}`, [
              ['IN', wrapInS],
              ['N', wrapN],
              ['OUT', wrapOutS],
            ])],
            hasPrecedingRungLogic, isAtNetworkEnd, ctx
          );
        }
      }
      // In S7-300/400 STL, operandless SLW/SRW shifts ACCU 1 by ACCU 2-L-L.
      // Loading count first (into ACCU 2) and IN second (into ACCU 1) matches
      // both the 2-input SHL_W/SHR_W LAD box and CPU semantics.
      const shiftCount =
        constCount !== null ? String(constCount) : formatWordOrNumericOperand(el.in2, '1');
      const body = [`L ${shiftCount};`, `L ${in1};`, `${op};`, `T ${out};`];
      return emitEnEnoBox(body, false, hasPrecedingRungLogic, isAtNetworkEnd, ctx);
    }

    // --- Analog FBs: plain STL arithmetic (no FC105/FC106/FB41 library
    // blocks: they are absent on S7-1500 and their REAL formals reject the
    // app's MW operands). INT words are converted ITD/DTR on load and
    // RND on store, so MW/MD/PIW/PQW operands all type-check. ---
    case 'SCALE':
    case 'UNSCALE': {
      const par = getAnalogParams(el);
      if (ctx.target === 'classic') {
        const loC = par.lo ?? 0;
        const hiC = par.hi ?? 100;
        const isScale = el.type === 'SCALE';
        // v57: generated variant FB, IN/OUT only, lo/hi/bipolar baked
        // into the body (no BIPOLAR:= FALSE BOOL constant, no wide pin
        // list - the two differences from the working analog calls).
        const rawLoC = par.bipolar ? -27648 : 0;
        const rawSpanC = par.bipolar ? 55296 : 27648;
        const key = `${el.type}:${loC}:${hiC}:${par.bipolar ? 1 : 0}`;
        const bodyC = isScale
          ? ['L #IN;', 'ITD;', 'DTR;', `L ${fmtReal(rawLoC)};`, '-R;',
             `L ${fmtReal(rawSpanC)};`, '/R;', `L ${fmtReal(hiC)};`, `L ${fmtReal(loC)};`, '-R;',
             '*R;', `L ${fmtReal(loC)};`, '+R;', 'T #RESULT;',
             'A(;', 'L #RESULT;', `L ${fmtReal(hiC)};`, '>R;', ');', 'JCN W91B;',
             `L ${fmtReal(hiC)};`, 'T #RESULT;', 'W91B: NOP 0;',
             'A(;', 'L #RESULT;', `L ${fmtReal(loC)};`, '<R;', ');', 'JCN W91C;',
             `L ${fmtReal(loC)};`, 'T #RESULT;', 'W91C: NOP 0;',
             'L #RESULT;', 'RND;', 'T #OUT;']
          : ['L #IN;', 'ITD;', 'DTR;', `L ${fmtReal(loC)};`, '-R;',
             `L ${fmtReal(hiC)};`, `L ${fmtReal(loC)};`, '-R;', '/R;',
             `L ${fmtReal(rawSpanC)};`, '*R;', `L ${fmtReal(rawLoC)};`, '+R;', 'T #RESULT;',
             'A(;', 'L #RESULT;', 'L 27648.0;', '>R;', ');', 'JCN W93B;',
             'L 27648.0;', 'T #RESULT;', 'W93B: NOP 0;',
             'A(;', 'L #RESULT;', `L ${fmtReal(rawLoC)};`, '<R;', ');', 'JCN W93C;',
             `L ${fmtReal(rawLoC)};`, 'T #RESULT;', 'W93C: NOP 0;',
             'L #RESULT;', 'RND;', 'T #OUT;'];
        const fbNum = ensureVariantFb(ctx, key, isScale ? 'SCALE_I' : 'UNSCALE_I',
          ['IN : INT;'], ['OUT : INT;'], [], ['RESULT : REAL;'], bodyC);
        const inC = ensureIntOperand(el.in1, isScale ? 'PIW 0' : 'MW 20', ctx);
        const outC = ensureIntOutput(el.out, isScale ? 'MW 20' : 'PQW 0', ctx);
        if (inC.preBoxes.length > 0 || outC.postBoxes.length > 0) {
          // Dword operand conversion chain around the box: semantics
          // preserved, but a box chain may still display as STL.
          flagCurrentNetworkStl(ctx);
        }
        const dbNum = allocateFbInstanceDb(`FB ${fbNum}`, ctx);
        return emitBoxChain(
          [
            ...inC.preBoxes,
            formatBoxCall(`FB ${fbNum}, DB ${dbNum}`, [
              ['IN', inC.operand],
              ['OUT', outC.operand],
            ]),
            ...outC.postBoxes,
          ],
          hasPrecedingRungLogic,
          isAtNetworkEnd,
          ctx
        );
      }

      const lo = par.lo ?? 0;
      const hi = par.hi ?? 100;
      const span = hi - lo === 0 ? 1 : hi - lo;
      const rawLo = par.bipolar ? -27648 : 0;
      const rawHi = 27648;
      const rawSpan = rawHi - rawLo;
      const scratch = allocateScratchMd(ctx);
      const body: string[] = [
        `// ${el.type} plain STL: LO=${fmtReal(lo)} HI=${fmtReal(hi)} BIPOLAR=${par.bipolar ? 'TRUE' : 'FALSE'} error bit ${addr} (not driven)`,
      ];
      if (el.type === 'SCALE') {
        const in1 = formatWordOrNumericOperand(el.in1, 'PIW 0');
        const out = formatWordOrNumericOperand(el.out, 'MW 20');
        body.push(
          ...loadRealLines(in1),
          `L ${fmtReal(rawLo)};`,
          '-R;',
          `L ${fmtReal(rawSpan)};`,
          '/R;',
          `L ${fmtReal(span)};`,
          '*R;',
          `L ${fmtReal(lo)};`,
          '+R;',
          `T ${scratch};`,
          ...clampRealLines(scratch, Math.min(lo, hi), Math.max(lo, hi), ctx),
          `L ${scratch};`,
          ...storeRealLines(out)
        );
      } else {
        const in1 = formatWordOrNumericOperand(el.in1, 'MW 20', true);
        const out = formatWordOrNumericOperand(el.out, 'PQW 0');
        body.push(
          ...loadRealLines(in1),
          `L ${fmtReal(lo)};`,
          '-R;',
          `L ${fmtReal(span)};`,
          '/R;',
          `L ${fmtReal(rawSpan)};`,
          '*R;',
          `L ${fmtReal(rawLo)};`,
          '+R;',
          `T ${scratch};`,
          ...clampRealLines(scratch, rawLo, rawHi, ctx),
          `L ${scratch};`,
          ...storeRealLines(out)
        );
      }
      return emitEnEnoBox(body, false, hasPrecedingRungLogic, isAtNetworkEnd, ctx);
    }

    case 'LIMIT': {
      const par = getAnalogParams(el);
      const mn = par.mn ?? par.lo ?? 0;
      const mx = par.mx ?? par.hi ?? 100;
      if (
        ctx.target === 'classic' &&
        Number.isInteger(mn) &&
        Number.isInteger(mx) &&
        mn >= -32768 &&
        mx <= 32767
      ) {
        // FC 22 LIMIT box call (INT form, LAD-displayable).
        ensureLibraryBlock(ctx, 'FC22', FC22_DEFINITION);
        const inC = ensureIntOperand(el.in1, 'MW 20', ctx);
        const outC = ensureIntOutput(el.out, 'MW 22', ctx);
        return emitBoxChain(
          [
            ...inC.preBoxes,
            formatBoxCall('FC 22', [
              ['MN', String(mn)],
              ['IN', inC.operand],
              ['MX', String(mx)],
              ['RET_VAL', outC.operand],
            ]),
            ...outC.postBoxes,
          ],
          hasPrecedingRungLogic,
          isAtNetworkEnd,
          ctx
        );
      }
      if (ctx.target === 'classic') flagCurrentNetworkStl(ctx);
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 20', true);
      const out = formatWordOrNumericOperand(el.out, 'MW 22', true);
      const scratch = allocateScratchMd(ctx);
      return emitEnEnoBox(
        [
          `// LIMIT plain STL MN=${fmtReal(mn)} MX=${fmtReal(mx)}`,
          ...loadRealLines(in1),
          `T ${scratch};`,
          ...clampRealLines(scratch, Math.min(mn, mx), Math.max(mn, mx), ctx),
          `L ${scratch};`,
          ...storeRealLines(out),
        ],
        false,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    case 'FILTER':
    case 'AVG': {
      const par = getAnalogParams(el);
      if (ctx.target === 'classic') {
        const alphaW =
          el.type === 'FILTER'
            ? 100 / ((par.tauMs ?? 1000) + 100)
            : 1 / Math.max(1, par.samples ?? 10);
        const wrapInF = intParamOperand(el.in1, 'MW 20');
        const wrapOutF = intParamOutput(el.out, 'MW 22');
        if (wrapInF && wrapOutF) {
          const isFilter = el.type === 'FILTER';
          ensureLibraryBlock(ctx, isFilter ? 'FB904' : 'FB907', isFilter ? FB904_DEFINITION : FB907_DEFINITION);
          const dbNum = allocateFbInstanceDb(isFilter ? 'FB 904' : 'FB 907', ctx);
          return emitBoxChain(
            [formatBoxCall(`${isFilter ? 'FB 904' : 'FB 907'}, DB ${dbNum}`, [
              ['IN', wrapInF],
              ['ALPHA', fmtReal(alphaW)],
              ['OUT', wrapOutF],
            ])],
            hasPrecedingRungLogic, isAtNetworkEnd, ctx
          );
        }
        // Series LAD boxes fallback (dword operands).
        const alphaC =
          el.type === 'FILTER'
            ? 100 / ((par.tauMs ?? 1000) + 100)
            : 1 / Math.max(1, par.samples ?? 10);
        const inC = ensureRealOperand(el.in1, 'MW 20', ctx);
        const stateC = allocateScratchMd(ctx);
        const tmpC = allocateScratchMd(ctx);
        const outC = ensureRealOutput(el.out, 'MW 22', ctx, stateC);
        const bodies: string[][] = [
          ...inC.preBoxes,
          [`L ${inC.operand};`, `L ${stateC};`, '-R;', `T ${tmpC};`],
          [`L ${tmpC};`, `L ${fmtReal(alphaC)};`, '*R;', `T ${tmpC};`],
          [`L ${stateC};`, `L ${tmpC};`, '+R;', `T ${stateC};`],
        ];
        if (outC.postBoxes.length > 0) {
          bodies.push(...outC.postBoxes);
        } else {
          bodies.push([`L ${stateC};`, `T ${outC.operand};`]);
        }
        return emitBoxChain(bodies, hasPrecedingRungLogic, isAtNetworkEnd, ctx);
      }
      const alpha =
        el.type === 'FILTER'
          ? 100 / ((par.tauMs ?? 1000) + 100)
          : 1 / Math.max(1, par.samples ?? 10);
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 20', true);
      const out = formatWordOrNumericOperand(el.out, 'MW 22', true);
      const state = allocateScratchMd(ctx);
      const tmp = allocateScratchMd(ctx);
      flagCurrentNetworkStl(ctx);
      return emitEnEnoBox(
        [
          `// ${el.type} plain STL approx (100ms scan assumed) alpha=${fmtReal(alpha)} state ${state}`,
          ...loadRealLines(in1),
          `T ${tmp};`,
          `L ${tmp};`,
          `L ${state};`,
          '-R;',
          `L ${fmtReal(alpha)};`,
          '*R;',
          `L ${state};`,
          '+R;',
          `T ${state};`,
          `L ${state};`,
          ...storeRealLines(out),
        ],
        false,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    case 'RAMP': {
      const par = getAnalogParams(el);
      if (ctx.target === 'classic') {
        const wrapInR = intParamOperand(el.in1, 'MW 20');
        const wrapOutR = intParamOutput(el.out, 'MW 22');
        if (wrapInR && wrapOutR) {
          ensureLibraryBlock(ctx, 'FB905', FB905_DEFINITION);
          const dbNum = allocateFbInstanceDb('FB 905', ctx);
          return emitBoxChain(
            [formatBoxCall(`FB 905, DB ${dbNum}`, [
              ['IN', wrapInR],
              ['STEP_UP', fmtReal((par.rateUp ?? 10) * 0.1)],
              ['STEP_DOWN', fmtReal(-(par.rateDown ?? 10) * 0.1)],
              ['OUT', wrapOutR],
            ])],
            hasPrecedingRungLogic, isAtNetworkEnd, ctx
          );
        }
        // Series LAD boxes fallback (dword operands).
        ensureLibraryBlock(ctx, 'FC22', FC22_DEFINITION);
        const inC = ensureRealOperand(el.in1, 'MW 20', ctx);
        const stateC = allocateScratchMd(ctx, 'REAL');
        const diffC = allocateScratchMd(ctx, 'REAL');
        const diffDint = allocateScratchMd(ctx, 'DINT');
        const scaledMw = allocateScratchMw(ctx, 'INT');
        const clampedMw = allocateScratchMw(ctx, 'INT');
        const tmpD = allocateScratchMd(ctx, 'DINT');
        const stepC = allocateScratchMd(ctx, 'REAL');
        const outC = ensureRealOutput(el.out, 'MW 22', ctx, stateC);
        const mnStep = -Math.round((par.rateDown ?? 10) * 100);
        const mxStep = Math.round((par.rateUp ?? 10) * 100);
        const bodies: string[][] = [
          ...inC.preBoxes,
          [`L ${inC.operand};`, `L ${stateC};`, '-R;', `T ${diffC};`],
          [`L ${diffC};`, 'L 1000.0;', '*R;', `T ${diffC};`],
          [`L ${diffC};`, 'RND;', `T ${diffDint};`],
          ...dintToIntBoxes(diffDint, scaledMw, ctx),
          formatBoxCall('FC 22', [
            ['MN', String(mnStep)],
            ['IN', scaledMw],
            ['MX', String(mxStep)],
            ['RET_VAL', clampedMw],
          ]),
          [`L ${clampedMw};`, 'ITD;', `T ${tmpD};`],
          [`L ${tmpD};`, 'DTR;', `T ${stepC};`],
          [`L ${stepC};`, 'L 1000.0;', '/R;', `T ${stepC};`],
          [`L ${stateC};`, `L ${stepC};`, '+R;', `T ${stateC};`],
        ];
        if (outC.postBoxes.length > 0) {
          bodies.push(...outC.postBoxes);
        } else {
          bodies.push([`L ${stateC};`, `T ${outC.operand};`]);
        }
        return emitBoxChain(bodies, hasPrecedingRungLogic, isAtNetworkEnd, ctx);
      }
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 20', true);
      const out = formatWordOrNumericOperand(el.out, 'MW 22', true);
      const state = allocateScratchMd(ctx);
      const diff = allocateScratchMd(ctx);
      flagCurrentNetworkStl(ctx);
      return emitEnEnoBox(
        [
          `// RAMP plain STL approx (100ms scan) RATE_UP=${par.rateUp ?? 10}/s RATE_DOWN=${par.rateDown ?? 10}/s state ${state}`,
          ...loadRealLines(in1),
          `L ${state};`,
          '-R;',
          `T ${diff};`,
          ...clampRealLines(diff, -((par.rateDown ?? 10) * 0.1), (par.rateUp ?? 10) * 0.1, ctx),
          `L ${state};`,
          `L ${diff};`,
          '+R;',
          `T ${state};`,
          `L ${state};`,
          ...storeRealLines(out),
        ],
        false,
        hasPrecedingRungLogic,
        isAtNetworkEnd,
        ctx
      );
    }

    case 'TOTALIZER': {
      const par = getAnalogParams(el);
      if (ctx.target === 'classic') {
        const wrapInT = intParamOperand(el.in1, 'MW 20');
        const wrapOutT = intParamOutput(el.out, 'MW 22');
        if (wrapInT && wrapOutT) {
          // v58: network 68 still displayed as STL in Matin's SIMATIC
          // Manager. The FB 908 call was the only remaining analog call
          // carrying a BOOL parameter (RESET:= I 8.1) and a tiny REAL
          // constant (PER_SCAN:= 0.000028); every working analog call
          // (FILTER/RAMP/AVG and the v57 SCALE/UNSCALE/PID variants) has
          // only INT operands + ordinary REAL constants, and the v56
          // BOOL-constant calls (BIPOLAR/MAN_ON) also displayed as STL.
          // Use a generated variant FB like SCALE/PID: PER_SCAN baked
          // into the body, and RESET becomes an INT pin (RST) fed from a
          // DB100 scratch word whose LSB is driven by a plain coil rung
          // (reset contact AND the saved enable), so the call site is
          // IN/RST/OUT - INT operands only, like FILTER's IN/ALPHA/OUT.
          // Without a reset address the variant is IN/OUT only.
          const perScanW = par.unit === 's' ? 0.1 : par.unit === 'min' ? 0.1 / 60 : 0.1 / 3600;
          const hasReset = Boolean(par.resetAddr);
          const resetAddr = hasReset ? formatAwlAddress(par.resetAddr) : '';
          // v60: bake the reset contact into the variant body (like SCALE/
          // PID bake their parameters) so the OB1 network is exactly the
          // working FILTER shape - IN/OUT call only, no RST DB100.DBW
          // parameter and no trailing DB100.DBX reset coil rung (the DBX
          // bit operand was the common difference in both STL screenshots).
          // Reset acts on scans where the box is enabled; a held reset
          // clears the total before each enabled scan's increment.
          const key = `TOTALIZER:${perScanW}:${resetAddr}`;
          const bodyT = [
            ...(hasReset
              ? [`A ${resetAddr};`, 'JCN W98A;', 'L 0.0;', 'T #TOTAL;', 'W98A: NOP 0;']
              : []),
            'L #IN;', 'ITD;', 'DTR;', `L ${fmtReal(perScanW)};`, '*R;',
            'L #TOTAL;', '+R;', 'T #TOTAL;', 'T #TMP;', 'L #TMP;', 'RND;', 'T #OUT;',
          ];
          const fbNum = ensureVariantFb(ctx, key, 'TOTALIZER_I',
            ['IN : INT;'], ['OUT : INT;'], ['TOTAL : REAL;'], ['TMP : REAL;'], bodyT);
          const dbNum = allocateFbInstanceDb(`FB ${fbNum}`, ctx);
          const main = emitBoxChain(
            [formatBoxCall(`FB ${fbNum}, DB ${dbNum}`, [
              ['IN', wrapInT],
              ['OUT', wrapOutT],
            ])],
            hasPrecedingRungLogic,
            !terminalCoilAddr && isAtNetworkEnd,
            ctx
          );
          return terminalCoilAddr ? [...main, `= ${terminalCoilAddr};`] : main;
        }
        // FB 902 TOTALIZER box call (dword operands).
        ensureLibraryBlock(ctx, 'FB902', FB902_DEFINITION);
        const dbNum = allocateFbInstanceDb('FB 902', ctx);
        const perScanC = par.unit === 's' ? 0.1 : par.unit === 'min' ? 0.1 / 60 : 0.1 / 3600;
        const inC = ensureRealOperand(el.in1, 'MW 20', ctx);
        const outC = ensureRealOutput(el.out, 'MW 22', ctx);
        return emitBoxChain(
          [
            ...inC.preBoxes,
            formatBoxCall(`FB 902, DB ${dbNum}`, [
              ['IN', inC.operand],
              ...(par.resetAddr ? [['RESET', formatAwlAddress(par.resetAddr)] as const] : []),
              ['PER_SCAN', fmtReal(perScanC)],
              ['OUT', outC.operand],
            ]),
            ...outC.postBoxes,
          ],
          hasPrecedingRungLogic,
          isAtNetworkEnd,
          ctx
        );
      }
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 20', true);
      const out = formatWordOrNumericOperand(el.out, 'MW 22', true);
      const state = allocateScratchMd(ctx);
      const perScan = par.unit === 's' ? 0.1 : par.unit === 'min' ? 0.1 / 60 : 0.1 / 3600;
      const body: string[] = [
        `// TOTALIZER plain STL approx (100ms scan) UNIT=per ${par.unit ?? 'h'} state ${state}`,
      ];
      if (par.resetAddr) {
        const skip = allocateInternalLabel(ctx);
        body.push(
          `A ${formatAwlAddress(par.resetAddr)};`,
          `JCN ${skip};`,
          'L 0.0;',
          `T ${state};`,
          `${skip}: NOP 0;`
        );
      }
      body.push(
        ...loadRealLines(in1),
        `L ${fmtReal(perScan)};`,
        '*R;',
        `L ${state};`,
        '+R;',
        `T ${state};`,
        `L ${state};`,
        ...storeRealLines(out)
      );
      flagCurrentNetworkStl(ctx);
      return emitEnEnoBox(body, false, hasPrecedingRungLogic, isAtNetworkEnd, ctx);
    }

    case 'HYSTERESIS': {
      const par = getAnalogParams(el);
      if (ctx.target === 'classic') {
        // SR flip-flop form: comparator logic on the S and R pins (no BLD 103,
        // which is strictly for CALL parameter staging).
        const hiC = par.hi ?? 80;
        const loC = par.lo ?? 20;
        const inFormatted = formatWordOrNumericOperand(el.in1, 'MW 20', true);
        const useIntCmp =
          isWordOperand(inFormatted) && Number.isInteger(hiC) && Number.isInteger(loC);
        const cmpLines = (threshold: number, op: string): string[] =>
          useIntCmp
            ? ['A(;', `L ${inFormatted};`, `L ${threshold};`, `${op}I;`, ');']
            : ['A(;', ...loadRealLines(inFormatted), `L ${fmtReal(threshold)};`, `${op}R;`, ');'];
        const lines: string[] = [];
        if (enableContactLine) {
          lines.push(enableContactLine);
          lines.push(...cmpLines(hiC, '>='));
          lines.push(`S ${addr};`);
          lines.push(enableContactLine);
          lines.push(...cmpLines(loC, '<='));
          lines.push(`R ${addr};`);
        } else if (hasPrecedingRungLogic) {
          const enableTemp = allocateNetworkTempBit(ctx);
          lines.push(`= ${enableTemp};`);
          lines.push(`A ${enableTemp};`);
          lines.push(...cmpLines(hiC, '>='));
          lines.push(`S ${addr};`);
          lines.push(`A ${enableTemp};`);
          lines.push(...cmpLines(loC, '<='));
          lines.push(`R ${addr};`);
        } else {
          lines.push(...cmpLines(hiC, '>='));
          lines.push(`S ${addr};`);
          lines.push(...cmpLines(loC, '<='));
          lines.push(`R ${addr};`);
        }
        lines.push(isAtNetworkEnd ? 'NOP 0;' : `A ${addr};`);
        return lines;
      }
      const in1 = formatWordOrNumericOperand(el.in1, 'MW 20', true);
      flagCurrentNetworkStl(ctx);
      return emitEnEnoBox(
        [
          `// HYSTERESIS plain STL ON>=${par.hi ?? 80} OFF<=${par.lo ?? 20} Q=${addr}`,
          'A(;',
          ...loadRealLines(in1),
          `L ${fmtReal(par.hi ?? 80)};`,
          '>=R;',
          ');',
          `S ${addr};`,
          'A(;',
          ...loadRealLines(in1),
          `L ${fmtReal(par.lo ?? 20)};`,
          '<=R;',
          ');',
          `R ${addr};`,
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
      if (ctx.target === 'classic') {
        // v57: generated variant FB, SP/PV/OUT only, gain/TI/TD/limits/
        // manual baked into the body (no MAN_ON:= FALSE BOOL constant,
        // no TIME constants, no wide pin list at the call site).
        const gainC = par.kp ?? 1;
        const tiS = Math.max(0, Math.round(par.tiMs ?? 0)) / 1000;
        const tdS = Math.max(0, Math.round(par.tdMs ?? 0)) / 1000;
        const hiC = par.hi ?? 100;
        const loC = par.lo ?? 0;
        const manC = par.manualValue ?? 0;
        const key = `PID:${gainC}:${tiS}:${tdS}:${hiC}:${loC}:${par.manual ? 1 : 0}:${manC}`;
        const bodyC: string[] = [
          'L #PV;', 'ITD;', 'DTR;', 'T #PV_R;',
          'L #SP;', 'ITD;', 'DTR;', 'L #PV_R;', '-R;', 'T #ERR;',
          `L ${fmtReal(tiS)};`, 'T #TI_S;',
          `L ${fmtReal(tdS)};`, 'T #TD_S;',
          'A(;', 'L #TI_S;', 'L 0.0;', '>R;', ');', 'JCN W96A;',
          `L ${fmtReal(gainC)};`, 'L 0.1;', '*R;', 'L #TI_S;', '/R;',
          'L #ERR;', '*R;', 'L #INTEGRAL;', '+R;', 'T #INTEGRAL;', 'W96A: NOP 0;',
          'A(;', 'L #INTEGRAL;', `L ${fmtReal(hiC)};`, '>R;', ');', 'JCN W96B;',
          `L ${fmtReal(hiC)};`, 'T #INTEGRAL;', 'W96B: NOP 0;',
          'A(;', 'L #INTEGRAL;', `L ${fmtReal(loC)};`, '<R;', ');', 'JCN W96C;',
          `L ${fmtReal(loC)};`, 'T #INTEGRAL;', 'W96C: NOP 0;',
          'L #ERR;', `L ${fmtReal(gainC)};`, '*R;', 'L #INTEGRAL;', '+R;', 'T #OUT_V;',
          'A(;', 'L #TD_S;', 'L 0.0;', '>R;', ');', 'JCN W96D;',
          'L #PV_R;', 'L #PREV_PV;', '-R;', `L ${fmtReal(gainC)};`, '*R;',
          'L #TD_S;', '*R;', 'L 0.1;', '/R;', 'NEGR;', 'L #OUT_V;', '+R;', 'T #OUT_V;',
          'W96D: NOP 0;',
        ];
        if (par.manual) {
          bodyC.push(`L ${fmtReal(manC)};`, 'T #OUT_V;');
        }
        bodyC.push(
          'A(;', 'L #OUT_V;', `L ${fmtReal(hiC)};`, '>R;', ');', 'JCN W96F;',
          `L ${fmtReal(hiC)};`, 'T #OUT_V;', 'W96F: NOP 0;',
          'A(;', 'L #OUT_V;', `L ${fmtReal(loC)};`, '<R;', ');', 'JCN W96G;',
          `L ${fmtReal(loC)};`, 'T #OUT_V;', 'W96G: NOP 0;',
          'L #PV_R;', 'T #PREV_PV;', 'L #OUT_V;', 'RND;', 'T #OUT;'
        );
        const fbNum = ensureVariantFb(ctx, key, 'PID_I',
          ['SP : INT;', 'PV : INT;'], ['OUT : INT;'],
          ['INTEGRAL : REAL;', 'PREV_PV : REAL;'],
          ['ERR : REAL;', 'OUT_V : REAL;', 'TI_S : REAL;', 'TD_S : REAL;', 'PV_R : REAL;'],
          bodyC);
        const spC = ensureIntOperand(el.in1, '50', ctx);
        const pvC = ensureIntOperand(el.in2, 'MW 20', ctx);
        const outC = ensureIntOutput(el.out, 'MW 28', ctx);
        if (spC.preBoxes.length > 0 || pvC.preBoxes.length > 0 || outC.postBoxes.length > 0) {
          flagCurrentNetworkStl(ctx);
        }
        const dbNum = allocateFbInstanceDb(`FB ${fbNum}`, ctx);
        return emitBoxChain(
          [
            ...spC.preBoxes,
            ...pvC.preBoxes,
            formatBoxCall(`FB ${fbNum}, DB ${dbNum}`, [
              ['SP', spC.operand],
              ['PV', pvC.operand],
              ['OUT', outC.operand],
            ]),
            ...outC.postBoxes,
          ],
          hasPrecedingRungLogic,
          isAtNetworkEnd,
          ctx
        );
      }

      const lo = par.lo ?? 0;
      const hi = par.hi ?? 100;
      const kp = par.kp ?? 1;
      const sp = formatWordOrNumericOperand(el.in1, '50.0', true);
      const pv = formatWordOrNumericOperand(el.in2, 'MW 20', true);
      const out = formatWordOrNumericOperand(el.out, 'MW 28', true);
      const scratch = allocateScratchMd(ctx);
      const integral = allocateScratchMd(ctx);
      const body: string[] = [
        `// PID plain STL PI approx (100ms scan, TD ignored): GAIN=${kp} TI_MS=${par.tiMs ?? 0} TD_MS=${par.tdMs ?? 0} OUT ${lo}..${hi}% integral ${integral}`,
      ];
      if (par.manual) {
        body.push(`L ${fmtReal(par.manualValue ?? 0)};`, `T ${scratch};`);
      } else {
        body.push(
          ...loadRealLines(sp),
          ...loadRealLines(pv),
          '-R;',
          `T ${scratch};`
        );
        if ((par.tiMs ?? 0) > 0) {
          const coeff = (kp * 100) / (par.tiMs as number);
          body.push(
            `L ${scratch};`,
            `L ${fmtReal(coeff)};`,
            '*R;',
            `L ${integral};`,
            '+R;',
            `T ${integral};`,
            ...clampRealLines(integral, Math.min(lo, hi), Math.max(lo, hi), ctx)
          );
        }
        body.push(
          `L ${scratch};`,
          `L ${fmtReal(kp)};`,
          '*R;',
          `L ${integral};`,
          '+R;',
          `T ${scratch};`
        );
      }
      body.push(
        ...clampRealLines(scratch, Math.min(lo, hi), Math.max(lo, hi), ctx),
        `L ${scratch};`,
        ...storeRealLines(out)
      );
      flagCurrentNetworkStl(ctx);
      return emitEnEnoBox(body, false, hasPrecedingRungLogic, isAtNetworkEnd, ctx);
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
    if (
      ctx.target === 'classic' &&
      hasPrecedingRungLogic &&
      nonEmptyLegs.some((leg) => (leg[0] as ElementNode).type === 'SAVE')
    ) {
      // v57: SAVE must be a parallel branch coil (BLD 102 form), not a
      // sequential assignment after the other coils.
      return emitSaveBranchOutputs(
        nonEmptyLegs.map((leg) => leg[0] as ElementNode),
        ctx
      );
    }
    const orderedLegs = [
      ...nonEmptyLegs.filter((leg) => (leg[0] as ElementNode).type !== 'SAVE'),
      ...nonEmptyLegs.filter((leg) => (leg[0] as ElementNode).type === 'SAVE'),
    ];
    const lines: string[] = [];
    orderedLegs.forEach((leg, legIdx) => {
      lines.push(
        ...emitElement(leg[0] as ElementNode, ctx, {
          hasPrecedingRungLogic,
          isTopLevelFirst: false,
          isAtNetworkEnd: isAtNetworkEnd && legIdx === orderedLegs.length - 1,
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

const SAVE_DEFERRABLE_COILS = new Set<ElementType>(['COIL', 'SET', 'RESET', 'MID']);

/**
 * v57: editor branch form for parallel outputs that include SAVE.
 * Sequential assignments ending in SAVE (A I; = M; = Q; SAVE;) and
 * SAVE + BR-contact continuation (SAVE; A BR; = Q;) both displayed as
 * STL in Matin's SIMATIC Manager: SAVE is a terminal coil, so it must
 * sit in its own parallel branch. The LAD editor stores the branch RLO
 * in a local temp bit and reloads it per branch with a BLD 102 marker:
 *   A I 0.7; = L 20.0;
 *   A L 20.0; BLD 102; = M 0.1;
 *   A L 20.0; BLD 102; SAVE;
 *   A L 20.0; BLD 102; = Q 0.4;
 * RLO after the branches is still the stored bit, so following series
 * logic ANDs correctly and BR holds the same RLO via the SAVE branch.
 */
function emitSaveBranchOutputs(outputs: ElementNode[], ctx: AwlExportContext): string[] {
  const tempBit = allocateNetworkTempBit(ctx);
  const lines: string[] = [`= ${tempBit};`];
  for (const out of outputs) {
    lines.push(`A ${tempBit};`, 'BLD 102;');
    if (out.type === 'SAVE') {
      lines.push('SAVE;');
    } else if (out.type === 'SET') {
      lines.push(`S ${formatAwlAddress(out.address, 'M 0.0')};`);
    } else if (out.type === 'RESET') {
      lines.push(`R ${formatAwlAddress(out.address, 'M 0.0')};`);
    } else {
      // MID / COIL
      lines.push(`= ${formatAwlAddress(out.address, 'M 0.0')};`);
    }
  }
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
  // A jump label at the start of a network must attach to the first logic
  // instruction (e.g. "L001: A I 8.6;"). Emitting "L001: NOP 0;" first makes
  // SIMATIC Manager show the whole network as STL instead of LAD.
  let pendingLabel: string | null = null;
  // SAVE (---(SAVE)) is terminal in STEP 7 V5.x LAD; defer it past
  // consecutive non-RLO-modifying simple coils (=, S, R) so BR and every
  // coil receive the exact same RLO while the rung stays LAD-displayable.
  let pendingSaveCount = 0;
  let pendingHysteresisContact: string | undefined;
  const pushEmitted = (emitted: string[]) => {
    if (pendingLabel && emitted.length > 0) {
      emitted = [`${pendingLabel}: ${emitted[0]}`, ...emitted.slice(1)];
      pendingLabel = null;
    }
    lines.push(...emitted);
  };
  const flushPendingSaves = () => {
    while (pendingSaveCount > 0) {
      pushEmitted(['SAVE;']);
      pendingSaveCount -= 1;
    }
  };

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const isLast = i === nodes.length - 1;
    const isAtNetworkEnd = seriesAtNetworkEnd && isLast;

    if (
      node.kind === 'ELEMENT' &&
      node.type === 'LBL' &&
      isTopLevelNetwork &&
      i === 0 &&
      !isLast
    ) {
      pendingLabel = resolveAwlLabel(node.address, ctx);
      continue;
    }

    if (node.kind === 'ELEMENT') {
      // v57: a run of simple outputs (MID/COIL/SET/RESET/SAVE) that
      // includes SAVE becomes parallel branch coils (BLD 102 form);
      // sequential assignments + SAVE displayed as STL (network 7).
      if (
        ctx.target === 'classic' &&
        hasLogic &&
        (SAVE_DEFERRABLE_COILS.has(node.type) || node.type === 'SAVE')
      ) {
        let runEnd = i;
        while (
          runEnd < nodes.length &&
          nodes[runEnd].kind === 'ELEMENT' &&
          (SAVE_DEFERRABLE_COILS.has((nodes[runEnd] as ElementNode).type) ||
            (nodes[runEnd] as ElementNode).type === 'SAVE')
        ) {
          runEnd += 1;
        }
        const run = nodes.slice(i, runEnd) as ElementNode[];
        if (run.length >= 2 && run.some((n) => n.type === 'SAVE')) {
          flushPendingSaves();
          pushEmitted(emitSaveBranchOutputs(run, ctx));
          hasLogic = true;
          i = runEnd - 1;
          continue;
        }
      }
      if (node.type === 'SAVE') {
        if (ctx.target === 'classic' && !isLast && hasLogic) {
          // SAVE before further series logic: branch SAVE coil, then
          // continue the main rung from the stored RLO bit.
          const tempBit = allocateNetworkTempBit(ctx);
          pushEmitted([`= ${tempBit};`, `A ${tempBit};`, 'BLD 102;', 'SAVE;', `A ${tempBit};`]);
          hasLogic = true;
          continue;
        }
        pendingSaveCount += 1;
        continue;
      }
      if (!SAVE_DEFERRABLE_COILS.has(node.type)) {
        flushPendingSaves();
      }

      // If a single simple contact directly feeds a classic HYSTERESIS SR box
      // (and is not the same bit mutated by S/R), inline that contact onto both
      // S and R pins instead of staging via "= L 20.0; BLD 103; A L 20.0;".
      if (
        ctx.target === 'classic' &&
        !hasLogic &&
        (node.type === 'NO' || node.type === 'NC') &&
        i + 1 < nodes.length
      ) {
        const nextNode = nodes[i + 1];
        if (nextNode.kind === 'ELEMENT' && nextNode.type === 'HYSTERESIS') {
          const contactAddr = formatAwlAddress((node.address || '').trim(), 'M 0.0');
          const hystAddr = formatAwlAddress((nextNode.address || '').trim(), 'M 0.0');
          if (contactAddr !== hystAddr) {
            pendingHysteresisContact = `${node.type === 'NC' ? 'AN' : 'A'} ${contactAddr};`;
            continue;
          }
        }
      }

      // If an IEC timer/counter box is immediately followed by a single terminal COIL,
      // bind that coil directly to Q:= in the SFB CALL and consume the terminal coil.
      let terminalCoilAddr: string | undefined;
      let consumedNextCoil = false;
      if (
        (IEC_BOX_SET.has(node.type) ||
          // v59: classic S_CUD/TOTALIZER emit their terminal coil
          // themselves (TOTALIZER then appends its reset rung after it).
          (ctx.target === 'classic' && (node.type === 'S_CUD' || node.type === 'TOTALIZER'))) &&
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

      const enableContactLine =
        node.type === 'HYSTERESIS' ? pendingHysteresisContact : undefined;
      pendingHysteresisContact = undefined;

      const emitted = emitElement(node, ctx, {
        hasPrecedingRungLogic: hasLogic,
        isTopLevelFirst: isTopLevelNetwork && i === 0,
        isAtNetworkEnd: isAtNetworkEnd || consumedNextCoil,
        depth,
        terminalCoilAddr,
        enableContactLine,
      });
      pushEmitted(emitted);
      if (node.type !== 'LBL') {
        hasLogic = true;
      }
      if (consumedNextCoil) {
        i += 1;
      }
    } else {
      flushPendingSaves();
      const emitted = emitBranch(node, ctx, depth, hasLogic, isAtNetworkEnd);
      pushEmitted(emitted);
      if (emitted.length > 0) {
        hasLogic = true;
      }
    }
  }

  flushPendingSaves();
  if (pendingLabel) {
    lines.push(`${pendingLabel}: NOP 0;`);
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
export function generateOb1Awl(
  project: AwlExportProject,
  options: { target?: 'classic' | 'tia' } = {}
): AwlExportResult {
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
    target: options.target ?? 'classic',
    nextScratchBit: 0,
    nextScratchMd: 0,
    nextScratchMw: 0,
    libraryBlocks: [],
    definedLibraryBlocks: new Set<string>(),
    scratchDbNumber: null,
    scratchDbEntries: [],
    nextScratchDbOffset: 0,
    usedDbNumbers: collectUsedDbNumbers(networks),
    nextVariantFb: 920,
    variantFbByKey: new Map<string, number>(),
    nextCudFb: 918,
    cudFbByKey: new Map<string, number>(),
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
    ...(ctx.target === 'tia'
      ? [
          'Initial_Call : BOOL;',
          'Remanence : BOOL;',
          // S7-1500 rejects a standard OB whose interface is < 20 bytes
          // ("interface of the standard OB is smaller than the minimum
          // value of 20 bytes"); the two BOOLs alone are only 2 bytes.
          // Five reserved DINTs pad VAR_TEMP to >= 20 bytes.
          'OB1_Reserved_1 : DINT;',
          'OB1_Reserved_2 : DINT;',
          'OB1_Reserved_3 : DINT;',
          'OB1_Reserved_4 : DINT;',
          'OB1_Reserved_5 : DINT;',
        ]
      : [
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
        ]),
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

  const scratchDbBlock = buildScratchDbBlock(ctx);
  const topBlocks: string[] = [
    ...(ctx.libraryBlocks.length > 0
      ? [
          [
            '// Library-style blocks below (FC 105 SCALE / FC 106 UNSCALE /',
            '// FC 22 LIMIT / FC 900 DI_TO_I / FB 41 CONT_C / FB 902 TOTALIZER /',
            '// FB 904/905/907/916/917/918 + generated FB 920+ single-box wrappers)',
            '// are defined in this source so the OB1 networks display as LAD boxes',
            '// and the source compiles without copying blocks from the STEP 7 library.',
            ...(scratchDbBlock
              ? [
                  `// DB ${ctx.scratchDbNumber} holds typed scratch/state data so all`,
                  '// networks fit within S7-300/400 memory limits without overlapping M memory.',
                ]
              : []),
            '// Compiling this source overwrites same-numbered blocks already',
            '// present in the project; check before compiling if you use the',
            '// genuine Siemens library blocks with these numbers.',
          ].join(CRLF),
          ...ctx.libraryBlocks,
        ]
      : []),
    ...(scratchDbBlock ? [scratchDbBlock] : []),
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
