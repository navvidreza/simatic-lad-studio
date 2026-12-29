import { BranchNode, ElementNode, LadderNode, Network, Pin2Config } from '../types/plc';
import { AwlExportProject, sanitizeAwlFilename } from './awlExport';
import { getAnalogParams, getTimerPresetMs, normalizeAddress, parseBitAddress } from './plcEngine';

/**
 * TIA Portal LAD export as SimaticML (Openness) XML.
 *
 * Generates a Document containing one SW.Blocks.OB ("Main", OB1, LAD) with
 * one SW.Blocks.CompileUnit per network. Each network is a FlgNet
 * (Parts/Wires) in the v5 network-source namespace (TIA V21).
 *
 * Import route in TIA Portal: right-click the PLC / Program blocks >
 * "Import external source..." is for STL/SCL; SimaticML XML blocks are
 * imported via Openness or, in newer TIA versions, by dragging the .xml
 * file onto "Program blocks" / External source files. The existing "Main"
 * OB is overwritten/replaced, so keep a backup.
 *
 * Prerequisites that this file cannot create by itself:
 *  - Instance DBs for IEC timers/counters (IEC_Timer_N_DB /
 *    IEC_Counter_N_DB) must already exist in the TIA project with the
 *    matching instruction type (TON/TOF/TP/TONR/CTU/CTD/CTUD). Create them
 *    in the GUI first (e.g. drag the instruction into a scratch network and
 *    let TIA create the DB with exactly that name), or rename after import.
 *  - Absolute operands (%I0.0, %MW10, ...) and symbolic tag names may need
 *    entries in the PLC tag table, depending on CPU / tag-table settings.
 *
 * Anything that cannot be represented faithfully is never silently dropped:
 * it is listed in `unsupported`, in the network comment text inside the XML,
 * and the network number is added to `stlNetworks` (networks that need
 * manual review / may be easier to keep as STL). Prerequisite warnings
 * (instance DBs, tag table, allocated temporaries) are also reported in
 * `unsupported` but do not by themselves flag a network in `stlNetworks`.
 *
 * Real TIA Portal import of this output has NOT been tested; part names and
 * pin names for the less common boxes (Sr/Rs, word logic, shifts, TONR/CTUD) are best-effort approximations of
 * the SimaticML registry and are flagged as warnings where they are used.
 */

export interface LadXmlUnsupported {
  /** 1-based network number the warning belongs to. */
  network: number;
  message: string;
}

export interface LadXmlExportResult {
  /** SimaticML XML document text (UTF-8, no XML comments). */
  content: string;
  /** Sanitized ASCII filename ending with -Main-LAD.xml. */
  filename: string;
  /** Unsupported elements, approximations and prerequisite warnings. */
  unsupported: LadXmlUnsupported[];
  /** Sorted 1-based networks with unsupported/approximated semantics. */
  stlNetworks: number[];
  /** Instance DB names referenced by timer/counter parts, in order. */
  instanceDbs: string[];
}

/** Sanitizes a project name into an ASCII filename ending in -Main-LAD.xml. */
export function sanitizeLadXmlFilename(projectName: string): string {
  return sanitizeAwlFilename(projectName || '').replace(/-OB1\.awl$/, '-Main-LAD.xml');
}

/* ------------------------------------------------------------------ */
/* XML helpers                                                         */
/* ------------------------------------------------------------------ */

function escText(text: string): string {
  return String(text ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escAttr(text: string): string {
  return escText(text).replace(/"/g, '&quot;');
}

function indent(xml: string, spaces: number): string {
  const pad = ' '.repeat(spaces);
  return xml
    .split('\n')
    .map((line) => (line ? pad + line : line))
    .join('\n');
}

/* ------------------------------------------------------------------ */
/* Wire model                                                          */
/* ------------------------------------------------------------------ */

type Source =
  | { kind: 'powerrail' }
  | { kind: 'pin'; uid: number; name: string }
  | { kind: 'access'; uid: number; falseLiteral?: boolean };

type Target =
  | { kind: 'pin'; uid: number; name: string }
  | { kind: 'ident'; uid: number }
  | { kind: 'powerrail' };

const POWERRAIL: Source = { kind: 'powerrail' };

function sourceKey(s: Source): string {
  if (s.kind === 'powerrail') return 'powerrail';
  if (s.kind === 'pin') return `pin:${s.uid}:${s.name}`;
  return `access:${s.uid}`;
}

function targetKey(t: Target): string {
  return t.kind === 'pin' ? `pin:${t.uid}:${t.name}` : t.kind === 'ident' ? `ident:${t.uid}` : 'powerrail';
}

function endpointXml(ep: Source | Target): string {
  if (ep.kind === 'powerrail') return '<Powerrail />';
  if (ep.kind === 'pin') return `<NameCon UId="${ep.uid}" Name="${escAttr(ep.name)}" />`;
  return `<IdentCon UId="${ep.uid}" />`;
}

interface WireRec {
  uid: number;
  source: Source;
  targets: Map<string, Target>;
}

interface TemplateVal {
  name: string;
  type: string;
  value: string;
}

interface PartOpts {
  version?: string;
  templates?: TemplateVal[];
  negated?: string[];
  instanceDb?: string;
}

/* ------------------------------------------------------------------ */
/* Global export context                                               */
/* ------------------------------------------------------------------ */

interface GlobalCtx {
  unsupported: LadXmlUnsupported[];
  stlNetworkSet: Set<number>;
  instanceDbs: string[];
  /** element object -> instance DB name */
  instanceByElement: Map<ElementNode, string>;
  /** "T1" -> instance DB name (first timer using that address) */
  timerDbByAddr: Map<string, string>;
  /** "C1" -> instance DB name */
  counterDbByAddr: Map<string, string>;
  usedMBits: Set<string>;
  usedWordBytes: Set<number>;
  nextTempMByte: number;
  nextTempMBit: number;
  nextTempMd: number;
  brTempBit: string | null;
}

const TIMER_TYPES = new Set([
  'TON', 'TOF', 'TP',
  'S_PULSE', 'S_PEXT', 'S_ODT', 'S_ODTS', 'S_OFFDT',
  'SP_COIL', 'SE_COIL', 'SD_COIL', 'SS_COIL', 'SF_COIL',
]);
const COUNTER_TYPES = new Set([
  'CTU', 'CTD', 'S_CU', 'S_CD', 'S_CUD', 'SC_COIL', 'CU_COIL', 'CD_COIL',
]);

function walkNodes(nodes: LadderNode[], fn: (el: ElementNode) => void): void {
  for (const node of nodes) {
    if (node.kind === 'ELEMENT') {
      fn(node);
      if (node.pinInRow) walkNodes(node.pinInRow, fn);
      if (node.pinSRow) walkNodes(node.pinSRow, fn);
      if (node.pinRRow) walkNodes(node.pinRRow, fn);
      if (node.pinCDRow) walkNodes(node.pinCDRow, fn);
    } else {
      for (const leg of node.branches) walkNodes(leg, fn);
    }
  }
}

function buildGlobalCtx(networks: Network[]): GlobalCtx {
  const ctx: GlobalCtx = {
    unsupported: [],
    stlNetworkSet: new Set(),
    instanceDbs: [],
    instanceByElement: new Map(),
    timerDbByAddr: new Map(),
    counterDbByAddr: new Map(),
    usedMBits: new Set(),
    usedWordBytes: new Set(),
    nextTempMByte: 200,
    nextTempMBit: 0,
    nextTempMd: 200,
    brTempBit: null,
  };

  // Collect already-used M bits / M word bytes so temporaries do not clash.
  const noteToken = (raw?: string) => {
    if (!raw) return;
    const s = normalizeAddress(raw);
    const bit = parseBitAddress(s);
    if (bit && bit.kind === 'M') ctx.usedMBits.add(bit.canonical);
    const word = /^M([BWD])(\d+)$/.exec(s);
    if (word) {
      const start = parseInt(word[2], 10);
      const size = word[1] === 'B' ? 1 : word[1] === 'W' ? 2 : 4;
      for (let i = 0; i < size; i++) ctx.usedWordBytes.add(start + i);
    }
  };

  let timerSeq = 0;
  let counterSeq = 0;
  const timerDbByKey = new Map<string, string>();
  const counterDbByKey = new Map<string, string>();

  for (const net of networks) {
    walkNodes(net.nodes, (el) => {
      noteToken(el.address);
      noteToken(el.edgeBit);
      noteToken(el.in1);
      noteToken(el.in2);
      noteToken(el.out);
      noteToken(el.pin2?.address);
      noteToken(el.pinS?.address);
      noteToken(el.pinCD?.address);
      noteToken(el.analog?.resetAddr);

      const addr = normalizeAddress(el.address || '');
      if (TIMER_TYPES.has(el.type)) {
        // Same T address = same timer state in the simulator, so share one
        // instance DB; anonymous IEC timers each get their own.
        const key = addr ? `addr:${addr}` : `el:${el.id}`;
        let db = timerDbByKey.get(key);
        if (!db) {
          db = `IEC_Timer_${timerSeq++}_DB`;
          timerDbByKey.set(key, db);
          ctx.instanceDbs.push(db);
        }
        ctx.instanceByElement.set(el, db);
        if (/^T\d+$/.test(addr) && !ctx.timerDbByAddr.has(addr)) {
          ctx.timerDbByAddr.set(addr, db);
        }
      } else if (COUNTER_TYPES.has(el.type)) {
        const key = addr ? `addr:${addr}` : `el:${el.id}`;
        let db = counterDbByKey.get(key);
        if (!db) {
          db = `IEC_Counter_${counterSeq++}_DB`;
          counterDbByKey.set(key, db);
          ctx.instanceDbs.push(db);
        }
        ctx.instanceByElement.set(el, db);
        if (/^C\d+$/.test(addr) && !ctx.counterDbByAddr.has(addr)) {
          ctx.counterDbByAddr.set(addr, db);
        }
      }
    });
  }
  return ctx;
}

function allocTempMBit(ctx: GlobalCtx): string {
  for (;;) {
    const cand = `M${ctx.nextTempMByte}.${ctx.nextTempMBit}`;
    ctx.nextTempMBit += 1;
    if (ctx.nextTempMBit > 7) {
      ctx.nextTempMBit = 0;
      ctx.nextTempMByte += 1;
    }
    if (!ctx.usedMBits.has(cand)) {
      ctx.usedMBits.add(cand);
      return cand;
    }
  }
}

function allocTempMd(ctx: GlobalCtx): string {
  for (;;) {
    const start = ctx.nextTempMd;
    ctx.nextTempMd += 4;
    let free = true;
    for (let i = 0; i < 4; i++) if (ctx.usedWordBytes.has(start + i)) free = false;
    if (free) {
      for (let i = 0; i < 4; i++) ctx.usedWordBytes.add(start + i);
      return `MD${start}`;
    }
  }
}

function allocTempMw(ctx: GlobalCtx): string {
  for (;;) {
    const start = ctx.nextTempMd;
    ctx.nextTempMd += 2;
    if (!ctx.usedWordBytes.has(start) && !ctx.usedWordBytes.has(start + 1)) {
      ctx.usedWordBytes.add(start);
      ctx.usedWordBytes.add(start + 1);
      return `MW${start}`;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Per-network FlgNet builder                                          */
/* ------------------------------------------------------------------ */

class NetworkBuilder {
  parts: string[] = [];
  wires = new Map<string, WireRec>();
  private wiredTargets = new Set<string>();
  private nextUId = 21;
  messages: string[] = [];
  private seenMessages = new Set<string>();
  instanceDbsUsed = new Set<string>();
  absoluteUsed = false;
  tempsUsed: string[] = [];
  private falseAccessUid: number | null = null;
  private partNames = new Map<number, string>();

  constructor(
    private ctx: GlobalCtx,
    public networkNumber: number
  ) {}

  private allocUId(): number {
    return this.nextUId++;
  }

  warn(message: string, opts: { stl?: boolean } = {}): void {
    if (opts.stl) this.ctx.stlNetworkSet.add(this.networkNumber);
    if (this.seenMessages.has(message)) return;
    this.seenMessages.add(message);
    this.messages.push(message);
    this.ctx.unsupported.push({ network: this.networkNumber, message });
  }

  /* ----- parts & accesses ----- */

  addPart(name: string, opts: PartOpts = {}): number {
    const uid = this.allocUId();
    this.partNames.set(uid, name);
    const children: string[] = [];
    // Real TIA exports put <Instance> before <TemplateValue> children.
    if (opts.instanceDb) {
      const instUid = this.allocUId();
      children.push(
        `<Instance Scope="GlobalVariable" UId="${instUid}"><Component Name="${escAttr(opts.instanceDb)}" /></Instance>`
      );
      this.instanceDbsUsed.add(opts.instanceDb);
    }
    for (const t of opts.templates ?? []) {
      children.push(
        `<TemplateValue Name="${escAttr(t.name)}" Type="${escAttr(t.type)}">${escText(t.value)}</TemplateValue>`
      );
    }
    for (const pin of opts.negated ?? []) {
      children.push(`<Negated Name="${escAttr(pin)}" />`);
    }
    const version = opts.version ? ` Version="${escAttr(opts.version)}"` : '';
    if (children.length === 0) {
      this.parts.push(`<Part Name="${escAttr(name)}"${version} UId="${uid}" />`);
    } else {
      this.parts.push(
        `<Part Name="${escAttr(name)}"${version} UId="${uid}">\n${indent(children.join('\n'), 2)}\n</Part>`
      );
    }
    return uid;
  }

  /** Absolute address -> symbolic PLC tag name (Q0.1 -> Q0_1, MW10 -> MW10).
   * TIA has no unnamed absolute operand in SimaticML: Component "%Q0.1" is
   * treated as a tag literally named %Q0.1 and fails compile ("Tag %Q0.1
   * not defined", real V21 2026-12-23). The importer creates these tags. */
  absTag(addr: string): string { return addr.replace('.', '_'); }

  /** Tag name encoding the expected TIA type: Real dword -> MD0R,
   * Word/BCD16 word -> MW0W; Int word / DInt/Time dword keep the plain
   * name. The importer parses the suffix and creates the tag with that
   * data type at the same absolute address. */
  typedTag(name: string, size: string, tagType?: string): string {
    if (tagType === 'Real' && size === 'D') return `${name}R`;
    if ((tagType === 'Word' || tagType === 'BCD16') && size === 'W') return `${name}W`;
    return name;
  }

  addGlobalAccess(components: string[]): number {
    const uid = this.allocUId();
    const comps = components.map((c) => `<Component Name="${escAttr(c)}" />`).join('');
    this.parts.push(
      `<Access Scope="GlobalVariable" UId="${uid}"><Symbol>${comps}</Symbol></Access>`
    );
    return uid;
  }

  addLiteralAccess(constantType: string, constantValue: string): number {
    const uid = this.allocUId();
    this.parts.push(
      `<Access Scope="LiteralConstant" UId="${uid}"><Constant><ConstantType>${escText(constantType)}</ConstantType><ConstantValue>${escText(constantValue)}</ConstantValue></Constant></Access>`
    );
    return uid;
  }

  falseSource(): Source {
    // Every occurrence needs its own Access node; reusing one Access UId in
    // several wires fails SimaticML import.
    return { kind: 'access', uid: this.addLiteralAccess('Bool', 'false'), falseLiteral: true };
  }

  /* ----- wires ----- */

  connect(source: Source, target: Target): void {
    const tKey = targetKey(target);
    // A pin must never appear in two wires; first connection wins.
    if (this.wiredTargets.has(tKey)) return;
    this.wiredTargets.add(tKey);
    const sKey = sourceKey(source);
    let wire = this.wires.get(sKey);
    if (!wire) {
      wire = { uid: this.allocUId(), source, targets: new Map() };
      this.wires.set(sKey, wire);
    }
    wire.targets.set(tKey, target);
  }

  connectPin(source: Source, uid: number, pin: string): void {
    this.connect(source, { kind: 'pin', uid, name: pin });
  }

  /** Wire an operand Access to a part pin (IdentCon -> NameCon). */
  wireOperand(uid: number, pin: string, accessUid: number): void {
    this.connect({ kind: 'access', uid: accessUid }, { kind: 'pin', uid, name: pin });
  }

  /** Wire a part output pin to an operand Access (NameCon -> IdentCon). */
  wireOutputToOperand(uid: number, pin: string, accessUid: number): void {
    this.connect({ kind: 'pin', uid, name: pin }, { kind: 'ident', uid: accessUid });
  }

  /* ----- operand resolution ----- */

  tempMBit(reason: string): string {
    const bit = allocTempMBit(this.ctx);
    this.tempsUsed.push(`%${bit}`);
    this.warn(`Allocated temporary %${bit} (${reason}); verify it is free in the TIA project.`);
    return bit;
  }

  tempMd(reason: string): string {
    const md = allocTempMd(this.ctx);
    this.tempsUsed.push(`%${md}`);
    this.warn(`Allocated temporary %${md} (${reason}); verify it is free in the TIA project.`);
    return md;
  }

  tempMw(reason: string): string {
    const mw = allocTempMw(this.ctx);
    this.tempsUsed.push(`%${mw}`);
    this.warn(`Allocated temporary %${mw} (${reason}); verify it is free in the TIA project.`);
    return mw;
  }

  /**
   * Resolve an operand token to an Access node. Absolute addresses become
   * "%I0.0"-style component names; numeric tokens become literal constants;
   * T/C bit operands become <instance DB>.Q when the timer/counter is known.
   */
  operandAccess(
    raw: string | undefined,
    opts: {
      fallback?: string;
      literalType?: 'Int' | 'Real' | 'Bool';
      /** output operands cannot be literals; empty falls back to a temp */
      isOutput?: boolean;
      what?: string;
      /** TIA data type the pin expects; encoded in the tag name (MD0R =
       * Real at %MD0, MW0W = Word at %MW0) so the importer creates the
       * tag with that type instead of DInt/Int (compile errors
       * "Real cannot be implicitly converted to DInt", real V21
       * 2026-12-23, networks 50-53/60/61 of the all-74 test). */
      tagType?: string;
    } = {}
  ): number {
    const token = String(raw ?? '').trim();
    if (!token) {
      if (opts.fallback) return this.operandAccess(opts.fallback, { ...opts, fallback: undefined });
      if (opts.isOutput) {
        const bit = this.tempMBit(`missing ${opts.what ?? 'output'} operand`);
        this.absoluteUsed = true;
        return this.addGlobalAccess([this.absTag(bit)]);
      }
      const lt = opts.literalType ?? 'Int';
      return this.addLiteralAccess(lt, lt === 'Bool' ? 'false' : lt === 'Real' ? '0.0' : '0');
    }

    const upper = normalizeAddress(token);

    if (upper === 'TRUE' || upper === 'FALSE') {
      return this.addLiteralAccess('Bool', upper.toLowerCase());
    }

    // Numeric literal
    if (/^[+-]?(\d+(\.\d*)?|\.\d+)(E[+-]?\d+)?$/.test(upper)) {
      const isReal = upper.includes('.') || upper.includes('E') || opts.literalType === 'Real';
      if (isReal) {
        const v = parseFloat(upper);
        const text = Number.isFinite(v) ? (Number.isInteger(v) ? `${v}.0` : String(v)) : '0.0';
        return this.addLiteralAccess('Real', text);
      }
      return this.addLiteralAccess('Int', String(Math.trunc(parseFloat(upper))));
    }

    // Invalid bit address x.8/x.9 (all-74 test had Q1.8, I3.8, Q3.8,
    // Q3.9): TIA has no such address and no tag is created for it, so
    // compile fails with an undefined tag. Carry into the next byte.
    const badBit = /^([IQM])(\d+)\.(\d+)$/.exec(upper);
    if (badBit && parseInt(badBit[3], 10) > 7) {
      const byte = parseInt(badBit[2], 10) + Math.floor(parseInt(badBit[3], 10) / 8);
      const carried = `${badBit[1]}${byte}.${parseInt(badBit[3], 10) % 8}`;
      this.warn(`Invalid bit address %${upper} normalized to %${carried} for TIA.`, { stl: true });
      this.absoluteUsed = true;
      return this.addGlobalAccess([this.absTag(carried)]);
    }

    // Bit address I/Q/M x.y
    const bit = parseBitAddress(upper);
    if (bit) {
      this.absoluteUsed = true;
      return this.addGlobalAccess([this.absTag(bit.canonical)]);
    }

    if (upper === 'BR') {
      if (!this.ctx.brTempBit) this.ctx.brTempBit = allocTempMBit(this.ctx);
      this.absoluteUsed = true;
      this.warn(
        `BR status bit approximated with temporary %${this.ctx.brTempBit} (SAVE/contacts); verify it is free in the TIA project.`,
        { stl: true }
      );
      return this.addGlobalAccess([this.absTag(this.ctx.brTempBit)]);
    }

    // Timer / counter bit operand -> instance DB Q
    const tc = /^([TC])(\d+)$/.exec(upper);
    if (tc) {
      const db =
        tc[1] === 'T' ? this.ctx.timerDbByAddr.get(upper) : this.ctx.counterDbByAddr.get(upper);
      if (db) {
        this.instanceDbsUsed.add(db);
        return this.addGlobalAccess([db, 'Q']);
      }
      this.warn(
        `Operand ${upper} has no matching timer/counter instance in this export; emitted as %${upper} and must be fixed manually in TIA.`,
        { stl: true }
      );
      this.absoluteUsed = true;
      return this.addGlobalAccess([this.absTag(upper)]);
    }

    // Peripheral / analog words: PIW->%IW, PQW->%QW, AIW->%IW, AQW->%QW, ...
    const periph = /^(PI|PQ|AI|AQ)([BWD])(\d+)$/.exec(upper);
    if (periph) {
      const area = periph[1] === 'PI' || periph[1] === 'AI' ? 'I' : 'Q';
      this.absoluteUsed = true;
      return this.addGlobalAccess([this.typedTag(`${area}${periph[2]}${periph[3]}`, periph[2], opts.tagType)]);
    }

    // Byte/word/dword: MW10, MD10, IW0, QW0, MB0, ...
    const word = /^([IQM])([BWD])(\d+)$/.exec(upper);
    if (word) {
      this.absoluteUsed = true;
      return this.addGlobalAccess([this.typedTag(upper, word[2], opts.tagType)]);
    }

    // DB reference DB1.DBW0 -> structured components (approximation)
    const dbRef = /^(DB\d+)\.(.+)$/.exec(upper);
    if (dbRef) {
      this.warn(`DB operand ${upper} emitted as structured symbol; verify the DB exists in TIA.`, {
        stl: true,
      });
      return this.addGlobalAccess([dbRef[1], dbRef[2]]);
    }

    // Symbolic tag name (preserve case, split structure dots)
    const symbol = token.replace(/^"|"$/g, '');
    return this.addGlobalAccess(symbol.split('.').filter(Boolean));
  }

  /** Edge-memory bit: valid M bit as-is, otherwise an allocated temporary. */
  edgeBitAccess(el: ElementNode): number {
    const raw = (el.edgeBit || '').trim();
    const parsed = raw ? parseBitAddress(raw) : null;
    if (parsed && parsed.kind === 'M') {
      this.absoluteUsed = true;
      return this.addGlobalAccess([this.absTag(parsed.canonical)]);
    }
    const bit = this.tempMBit(`edge memory for ${el.type}`);
    this.absoluteUsed = true;
    return this.addGlobalAccess([this.absTag(bit)]);
  }

  edgeBitAddr(el: ElementNode): string {
    const raw = (el.edgeBit || '').trim();
    const parsed = raw ? parseBitAddress(raw) : null;
    if (parsed && parsed.kind === 'M') { this.absoluteUsed = true; return parsed.canonical; }
    return this.tempMBit(`edge memory for ${el.type}`);
  }

  /**
   * Terminate the rung. In SimaticML the <Powerrail/> endpoint is only ever
   * the LEFT rail (a wire source feeding rung-start "in" pins); wiring a
   * final "out" pin back to <Powerrail/> is rejected by TIA V21 ("The power
   * rail contains an invalid connection to ... at pin \"out\"", verified on
   * a real V21 import 2026-12-23). A final Coil "out" is simply left
   * unconnected, which the same import accepted (networks ending in Coil
   * passed before this termination existed). If the rung ends in a non-coil
   * power-out pin (Contact/O/comparator "out", box "eno"), land it on a
   * dummy Coil to a temporary bit so the rung ends in a coil, again with
   * the coil "out" unconnected. Skipped when the source was already
   * consumed (e.g. SCoil/RCoil return their input, which is already wired).
   */
  terminateRung(source: Source): void {
    if (source.kind !== 'pin') return;
    if (this.wires.has(sourceKey(source))) return;
    if (this.partNames.get(source.uid) === 'Coil') return;
    const bit = this.tempMBit('rung termination (network does not end in a coil)');
    this.absoluteUsed = true;
    const uid = this.addPart('Coil');
    this.connectPin(source, uid, 'in');
    this.wireOperand(uid, 'operand', this.addGlobalAccess([this.absTag(bit)]));
  }

  buildFlgNet(): string {
    const wireXml: string[] = [];
    // TIA V21 rejects any defined-but-unused reference ("The reference
    // with the UID '25' is defined but not used", SS_COIL network in the
    // all-74 test, real import 2026-12-23): flowSource() materializes a
    // Bool-false Access through an always-false contact, leaving the
    // literal Access itself unwired. Prune every top-level Part/Access
    // whose UId no wire references. (Instance children are nested inside
    // their Part and are not wire endpoints, so they are kept with it.)
    const usedUIds = new Set<number>();
    for (const wire of this.wires.values()) {
      if (wire.source.kind !== 'powerrail') usedUIds.add(wire.source.uid);
      for (const target of wire.targets.values()) {
        if (target.kind !== 'powerrail') usedUIds.add(target.uid);
      }
      const endpoints = [endpointXml(wire.source)];
      for (const target of wire.targets.values()) endpoints.push(endpointXml(target));
      wireXml.push(`<Wire UId="${wire.uid}">\n${indent(endpoints.join('\n'), 2)}\n</Wire>`);
    }
    const usedParts = this.parts.filter((part) => {
      const m = part.match(/\bUId="(\d+)"/);
      return m !== null && usedUIds.has(Number(m[1]));
    });
    const partsXml = usedParts.length
      ? `<Parts>\n${indent(usedParts.join('\n'), 2)}\n</Parts>`
      : '<Parts />';
    const wiresXml = wireXml.length
      ? `<Wires>\n${indent(wireXml.join('\n'), 2)}\n</Wires>`
      : '<Wires />';
    return `<FlgNet xmlns="http://www.siemens.com/automation/Openness/SW/NetworkSource/FlgNet/v5">\n${indent(partsXml, 2)}\n${indent(wiresXml, 2)}\n</FlgNet>`;
  }
}

/* ------------------------------------------------------------------ */
/* Ladder compilation                                                  */
/* ------------------------------------------------------------------ */

function isRealToken(raw: string | undefined): boolean {
  const s = normalizeAddress(raw || '');
  if (/^[+-]?\d+\.\d+(E[+-]?\d+)?$/.test(s)) return true;
  return /^(MD|ID|QD|PID|PQD)\d+$/.test(s);
}

function presetValue(el: ElementNode): number {
  const raw = el.presetValue ?? 5;
  if (!Number.isFinite(raw)) return 5;
  return Math.max(0, Math.min(999, Math.trunc(raw)));
}

class Compiler {
  constructor(
    private b: NetworkBuilder,
    private ctx: GlobalCtx
  ) {}

  /** Compile a series of nodes; returns the power-out source. */
  series(nodes: LadderNode[], input: Source, atRail: boolean): Source {
    let current = input;
    let rail = atRail;
    for (const node of nodes) {
      if (node.kind === 'ELEMENT') {
        current = this.element(node, current, rail);
        rail = false;
      } else {
        const hasContent = node.branches.some((leg) => leg.length > 0);
        current = this.branch(node, current, rail);
        if (hasContent) rail = false;
      }
    }
    return current;
  }

  private branch(node: BranchNode, input: Source, atRail: boolean): Source {
    if (node.closed === false) {
      const mainLeg = node.branches[0] ?? [];
      const secondary = node.branches.slice(1).filter((leg) => leg.length > 0);
      if (secondary.length > 0) {
        this.b.warn(
          'Unclosed parallel branch: secondary leg(s) are not connected in the simulator and were omitted from the LAD export.',
          { stl: true }
        );
      }
      if (mainLeg.length === 0) return this.b.falseSource();
      return this.series(mainLeg, input, atRail);
    }
    const legs = node.branches.filter((leg) => leg.length > 0);
    if (legs.length === 0) return this.b.falseSource();
    if (legs.length === 1) return this.series(legs[0], input, atRail);

    const uid = this.b.addPart('O', {
      templates: [{ name: 'Card', type: 'Cardinality', value: String(legs.length) }],
    });
    legs.forEach((leg, i) => {
      const legOut = this.series(leg, input, atRail);
      this.b.connectPin(this.flowSource(legOut, 'parallel branch'), uid, `in${i + 1}`);
    });
    return { kind: 'pin', uid, name: 'out' };
  }

  /**
   * Primary pin row: a non-empty row is ANDed with the preceding rung power
   * (compiled in series from it); an empty row means false at the bare rail
   * and the preceding power after logic; a missing row means the preceding
   * power (rail = true), matching the simulator engine.
   */
  private primaryPin(
    row: LadderNode[] | undefined,
    input: Source,
    atRail: boolean
  ): Source {
    if (row === undefined) return input;
    if (row.length > 0) return this.series(row, input, atRail);
    return atRail ? this.b.falseSource() : input;
  }

  /** Secondary pin row: independent logic from the power rail, or legacy pin. */
  private secondaryPin(
    row: LadderNode[] | undefined,
    legacy: Pin2Config | undefined
  ): Source {
    if (row !== undefined) {
      if (row.length > 0) return this.series(row, POWERRAIL, true);
      return this.b.falseSource();
    }
    if (legacy?.address) {
      const uid = this.b.addPart('Contact', {
        negated: legacy.contactType === 'NC' ? ['operand'] : [],
      });
      this.b.connectPin(POWERRAIL, uid, 'in');
      this.b.wireOperand(uid, 'operand', this.b.operandAccess(legacy.address));
      return { kind: 'pin', uid, name: 'out' };
    }
    return this.b.falseSource();
  }

  private hasSecondaryLogic(row: LadderNode[] | undefined, legacy: Pin2Config | undefined): boolean {
    if (row !== undefined) return row.length > 0;
    return Boolean(legacy?.address);
  }

  private contact(input: Source, address: string | undefined, negated: boolean): Source {
    if (!(address || '').trim()) address = this.b.tempMBit('missing contact operand');
    const uid = this.b.addPart('Contact', { negated: negated ? ['operand'] : [] });
    this.b.connectPin(input, uid, 'in');
    this.b.wireOperand(
      uid,
      'operand',
      this.b.operandAccess(address, { literalType: 'Bool' })
    );
    return { kind: 'pin', uid, name: 'out' };
  }

  /**
   * Powerrail may only feed a Contact/Coil "in" pin; wiring it directly to
   * a box pin (CTD CD, timer IN, Sr s, comparator pre, box en, O inN, ...)
   * is rejected by TIA V21 ("The power rail contains an invalid connection
   * to ... at pin \"CD\"", real import 2026-12-23). Materialize rail power
   * through an always-true NC contact on a never-written temp bit.
   */
  private flowSource(source: Source, what: string): Source {
    if (source.kind === 'powerrail') {
      const bit = this.b.tempMBit(`always-true rail feed for ${what}`);
      return this.contact(POWERRAIL, bit, true);
    }
    if (source.kind === 'access' && source.falseLiteral) {
      // A Bool false literal wired straight to a box pin (CTD CD in the
      // all-74 test) is also rejected by TIA V21 as an invalid power-rail
      // connection; feed it through an always-false NO contact instead.
      const bit = this.b.tempMBit(`always-false feed for ${what}`);
      return this.contact(POWERRAIL, bit, false);
    }
    return source;
  }

  private coil(
    input: Source,
    name: 'Coil' | 'SCoil' | 'RCoil',
    address: string | undefined,
    negated = false
  ): Source {
    const uid = this.b.addPart(name, { negated: negated ? ['operand'] : [] });
    this.b.connectPin(input, uid, 'in');
    this.b.wireOperand(
      uid,
      'operand',
      this.b.operandAccess(address, { isOutput: true, what: `${name} operand` })
    );
    // Only Coil has an "out" pin; SCoil/RCoil pass the input power through.
    return name === 'Coil' ? { kind: 'pin', uid, name: 'out' } : input;
  }

  /** AND the given source with NOT(resetSource) via a temp bit + NC contact. */
  private andNot(input: Source, resetSource: () => Source, what: string): Source {
    // Materialize input first: resuming the input rung after the reset
    // sub-rung breaks TIA flow ordering ("elements must be sorted
    // according to the current flow", real V21 import 2026-12-23).
    const inBit = this.b.tempMBit(`input signal for ${what}`);
    this.coil(input, 'Coil', inBit);
    const bit = this.b.tempMBit(`reset signal for ${what}`);
    this.coil(resetSource(), 'Coil', bit);
    const sig = this.contact(POWERRAIL, inBit, false);
    return this.contact(sig, bit, true);
  }

  /**
   * Edge detection without the PBox/NBox instruction: TIA V21 rejects
   * <Part Name="PBox" Version="1.0"> ("Cannot find an instruction with
   * name 'PBox' and version '1.0'", real import 2026-12-23) and the real
   * PBox pins are in/bit/out (no operand). Equivalent contact logic:
   * pulse = signal AND NOT prev (rising) / NOT signal AND prev (falling),
   * then prev := signal. Only Contact/Coil parts, which import cleanly.
   */
  private edgePulse(signalBit: string, prevBit: string, rising: boolean): string {
    const pulse = this.b.tempMBit('edge pulse');
    const sig = this.contact(POWERRAIL, signalBit, !rising);
    const prev = this.contact(sig, prevBit, rising);
    this.coil(prev, 'Coil', pulse);
    const sigAgain = this.contact(POWERRAIL, signalBit, false);
    this.coil(sigAgain, 'Coil', prevBit);
    return pulse;
  }

  private seriesEdge(input: Source, el: ElementNode, rising: boolean): Source {
    const bit = this.b.tempMBit(`signal scanned by ${el.type}`);
    this.coil(input, 'Coil', bit);
    const pulse = this.edgePulse(bit, this.b.edgeBitAddr(el), rising);
    return this.contact(POWERRAIL, pulse, false);
  }

  private enEnoBox(
    input: Source,
    partName: string,
    opts: PartOpts,
    wirePins: (uid: number) => void
  ): Source {
    const en = this.flowSource(input, `${partName} en`);
    // No Version attribute: TIA V21 rejects Version="1.0" on the basic
    // en/eno boxes ("Cannot find an instruction with name 'Add' and
    // version '1.0'", all-74 diagnose 2026-12-23, networks 42-59), the
    // same as Sr/Rs and the comparators. IEC timers/counters keep
    // Version="1.0" (proven on the real V21 import). Limit with
    // Version="1.0" also failed ("ENO cannot be deactivated", network
    // 62) even though eno was wired to the following coil, so the
    // versioned variant is not used for any en/eno box. (Limit/NORM_X
    // parts are not emitted at all; see SCALE/LIMIT below.) The eno pin is
    // always returned as the rung power-out source, so it is wired to
    // the next element or terminated on a dummy coil, never left open.
    const uid = this.b.addPart(partName, { ...opts });
    this.b.connectPin(en, uid, 'en');
    wirePins(uid);
    return { kind: 'pin', uid, name: 'eno' };
  }

  private numericPin(
    uid: number,
    pin: string,
    raw: string | undefined,
    fallback: string,
    real: boolean,
    isOutput = false,
    tagType?: string
  ): void {
    this.b.wireOperand(
      uid,
      pin,
      this.b.operandAccess(raw, {
        fallback,
        literalType: real ? 'Real' : 'Int',
        isOutput,
        what: pin,
        tagType: tagType ?? (real ? 'Real' : 'Int'),
      })
    );
  }

  /** Natural TIA type of an absolute word token, or null for literals /
   * symbols (assumed to already match the pin). */
  private tokenSize(raw: string | undefined): 'B' | 'W' | 'D' | null {
    const m = /^(?:[IQM]|PI|PQ|AI|AQ)([BWD])\d+$/.exec(normalizeAddress(raw || ''));
    return m ? (m[1] as 'B' | 'W' | 'D') : null;
  }

  /**
   * Type coercion for box operands. A Real pin wired to an MW (Int) tag
   * or an Int pin wired to an MD (DInt) tag fails TIA compile ("data
   * type of the actual parameter does not match"), so mismatched-size
   * absolute operands go through a Convert box into a temporary of the
   * pin's type. Matching operands keep the typed-tag suffix route
   * (MD0R Real / MW0W Word). Returns the (possibly converted) enable
   * source and the token to wire to the pin.
   */
  private coerceInput(
    input: Source,
    raw: string,
    desired: string
  ): [Source, string] {
    const size = this.tokenSize(raw);
    if (!size) return [input, raw];
    const conv = (src: string, temp: string): [Source, string] => [
      this.convertBox(input, src, desired, raw, temp),
      temp,
    ];
    if (desired === 'Real' && size === 'W') return conv('Int', this.b.tempMd('operand converted Int to Real'));
    if (desired === 'Real' && size === 'B') return conv('Byte', this.b.tempMd('operand converted Byte to Real'));
    if (desired === 'Int' && size === 'D') return conv('DInt', this.b.tempMw('operand converted DInt to Int'));
    if (desired === 'Int' && size === 'B') return conv('Byte', this.b.tempMw('operand converted Byte to Int'));
    if ((desired === 'Word' || desired === 'BCD16') && size === 'B') {
      return conv('Byte', this.b.tempMw('operand converted Byte to Word'));
    }
    if ((desired === 'Word' || desired === 'BCD16' || desired === 'DInt') && size !== 'W' && desired !== 'DInt') {
      this.b.warn(`Operand ${raw} size does not match ${desired} pin; verify its type in TIA.`, { stl: true });
    }
    return [input, raw];
  }

  /** True when an output token cannot take the box's result type directly. */
  private outputMismatch(raw: string, desired: string): string | null {
    const size = this.tokenSize(raw);
    if (!size) return null;
    if (desired === 'Real' && size === 'W') return 'Int';
    if (desired === 'Real' && size === 'B') return 'Byte';
    if (desired === 'Int' && size === 'D') return 'DInt';
    if (desired === 'Int' && size === 'B') return 'Byte';
    if ((desired === 'Word' || desired === 'BCD16') && size === 'B') return 'Byte';
    return null;
  }

  /**
   * Build a box with typed operands: coerce inputs, and if the output
   * token size mismatches the result type, land the result in a
   * temporary and Convert it to the user's output token.
   */
  private typedBox(
    input: Source,
    ins: Array<[string, string]>,
    outTok: string,
    outType: string,
    build: (en: Source, inToks: string[], outTok: string) => Source
  ): Source {
    let en = input;
    const inToks: string[] = [];
    for (const [tok, desired] of ins) {
      const [nextEn, coerced] = this.coerceInput(en, tok, desired);
      en = nextEn;
      inToks.push(coerced);
    }
    const destType = this.outputMismatch(outTok, outType);
    if (!destType) return build(en, inToks, outTok);
    const temp = outType === 'Real'
      ? this.b.tempMd('box result before type conversion')
      : this.b.tempMw('box result before type conversion');
    const boxOut = build(en, inToks, temp);
    return this.convertBox(boxOut, outType, destType, temp, outTok);
  }


  /** Math box; Card only on Add/Mul (V21: Card invalid on Sub/Div, diagnose 2026-12-23 networks 47/49/51/53; Add/Mul with Card=2 imported OK). */
  private mathBox(input: Source, partName: 'Add'|'Sub'|'Mul'|'Div', real: boolean, in1: string, in2: string, out: string): Source {
    const templates: TemplateVal[] = [{ name: 'SrcType', type: 'Type', value: real ? 'Real' : 'Int' }];
    if (partName === 'Add' || partName === 'Mul') templates.push({ name: 'Card', type: 'Cardinality', value: '2' });
    const type = real ? 'Real' : 'Int';
    return this.typedBox(input, [[in1, type], [in2, type]], out, type, (en, ins, outTok) =>
      this.enEnoBox(en, partName, { templates }, (uid) => {
        this.numericPin(uid, 'in1', ins[0], real ? 'MD0' : 'MW0', real);
        this.numericPin(uid, 'in2', ins[1], real ? '1.0' : '1', real);
        this.numericPin(uid, 'out', outTok, real ? 'MD4' : 'MW2', real, true);
      }));
  }

  private convertBox(input: Source, src: string, dest: string, inTok: string, outTok: string): Source {
    return this.enEnoBox(input, 'Convert', {
      templates: [
        { name: 'SrcType', type: 'Type', value: src },
        { name: 'DestType', type: 'Type', value: dest },
      ],
    }, (uid) => {
      this.numericPin(uid, 'in', inTok, 'MW0', src === 'Real', false, src);
      this.numericPin(uid, 'out', outTok, 'MD4', dest === 'Real', true, dest);
    });
  }

  private moveBox(input: Source, inTok: string, outTok: string, real: boolean): Source {
    const type = real ? 'Real' : 'Int';
    return this.typedBox(input, [[inTok, type]], outTok, type, (en, ins, out) =>
      this.enEnoBox(en, 'Move', { templates: [{ name: 'Card', type: 'Cardinality', value: '1' }] }, (uid) => {
        this.numericPin(uid, 'in', ins[0], real ? 'MD0' : 'MW0', real);
        this.numericPin(uid, 'out1', out, real ? 'MD4' : 'MW2', real, true);
      }));
  }

  /**
   * LIMIT without the Limit part: TIA V21 (S7-300 project) rejects it with
   * "ENO cannot be deactivated for the 'Limit' instruction" even with eno
   * wired (diagnose 2026-12-23, network 62), like NORM_X which does not
   * exist on S7-300. Equivalent with proven parts only: Move in->out,
   * then Lt/Gt comparators Move mn/mx over it. Returns en as power-out.
   */
  private limitClamp(input: Source, inTok: string, mn: number, mx: number, outTok: string, real: boolean): Source {
    const enBit = this.b.tempMBit('LIMIT enable signal');
    this.coil(input, 'Coil', enBit);
    const en1 = this.contact(POWERRAIL, enBit, false);
    this.b.terminateRung(this.moveBox(en1, inTok, outTok, real));
    for (const [partName, bound] of [['Lt', mn], ['Gt', mx]] as Array<['Lt'|'Gt', number]>) {
      const pre = this.contact(POWERRAIL, enBit, false);
      const uid = this.b.addPart(partName, {
        templates: [{ name: 'SrcType', type: 'Type', value: real ? 'Real' : 'Int' }],
      });
      this.b.connectPin(pre, uid, 'pre');
      this.numericPin(uid, 'in1', inTok, real ? 'MD0' : 'MW0', real);
      this.numericPin(uid, 'in2', String(bound), real ? '0.0' : '0', real);
      const cmpOut: Source = { kind: 'pin', uid, name: 'out' };
      this.b.terminateRung(this.moveBox(cmpOut, String(bound), outTok, real));
    }
    return this.contact(POWERRAIL, enBit, false);
  }

  /**
   * Timer/counter Q handling. TIA V21 requires every pin of an IEC
   * timer/counter part to be wired (import fails with "The connection
   * with the name 'ET' is not connected..."), and a pin-sourced wire to a
   * variable must not carry extra targets. So Q is always wired to a bit
   * operand (the element's bit `out`, else a temporary) and downstream
   * power reads that bit back through a contact.
   */
  private qSource(el: ElementNode, uid: number): Source {
    const out = (el.out || '').trim();
    const qAddr = out && parseBitAddress(out)
      ? out
      : this.b.tempMBit(`${el.type} Q operand (Q pin must be wired for TIA import)`);
    this.b.wireOutputToOperand(uid, 'Q', this.b.operandAccess(qAddr, { isOutput: true, what: 'Q' }));
    return this.contact(POWERRAIL, qAddr, false);
  }

  private valueOutPin(el: ElementNode, uid: number, pin: 'ET' | 'CV'): void {
    const out = (el.out || '').trim();
    if (out && !parseBitAddress(out)) {
      this.b.wireOutputToOperand(uid, pin, this.b.operandAccess(out, { isOutput: true, what: pin, tagType: pin === 'ET' ? 'Time' : 'Int' }));
      return;
    }
    // ET/CV must be wired or TIA V21 import fails ("connection 'ET' is not
    // connected"); OpenCon is not usable for this. Park the value in a
    // temporary MD (ET is Time/DInt) or MW (CV is Int).
    const temp = pin === 'ET'
      ? this.b.tempMd(`${el.type} ET output (ET pin must be wired for TIA import)`)
      : this.b.tempMw(`${el.type} CV output (CV pin must be wired for TIA import)`);
    this.b.wireOutputToOperand(uid, pin, this.b.operandAccess(temp, { isOutput: true, what: pin }));
  }

  private timer(
    el: ElementNode,
    partName: string,
    inSource: Source,
    resetRow: LadderNode[] | undefined,
    resetLegacy: Pin2Config | undefined,
    opts: { hasResetPin?: boolean } = {}
  ): Source {
    let inSig = inSource;
    const hasReset = this.hasSecondaryLogic(resetRow, resetLegacy);
    let resetSig: Source | null = null;
    if (hasReset && !opts.hasResetPin) {
      if (partName === 'TON') {
        // TON with IN forced false resets ET/Q: a faithful approximation.
        // Reset logic is emitted inside andNot, after the input is
        // materialized, to keep parts in current-flow order.
        inSig = this.andNot(inSig, () => this.secondaryPin(resetRow, resetLegacy), `${el.type} reset`);
        this.b.warn(
          `${el.type} reset pin approximated by forcing TON IN false while reset is active (IEC TON has no R pin in TIA).`,
          { stl: true }
        );
        resetSig = null;
      } else {
        this.b.warn(
          `${el.type} reset pin is not supported by the TIA ${partName} instruction and was omitted; reset behaviour will differ.`,
          { stl: true }
        );
        resetSig = null;
      }
    }

    inSig = this.flowSource(inSig, `${partName} IN`);
    const resetSig2 = opts.hasResetPin
      ? (hasReset ? this.flowSource(this.secondaryPin(resetRow, resetLegacy), `${partName} R`) : this.flowSource(this.b.falseSource(), `${partName} R`))
      : null;
    const db = this.ctx.instanceByElement.get(el);
    const uid = this.b.addPart(partName, {
      version: '1.0',
      instanceDb: db,
      // TIA V21 requires the time_type template on IEC timer parts
      // (TON/TOF/TP/TONR); without it import fails with
      // "TemplateValue 'time_type' ... is missing".
      templates: [{ name: 'time_type', type: 'Type', value: 'Time' }],
    });
    this.b.connectPin(inSig, uid, 'IN');
    if (opts.hasResetPin && resetSig2) this.b.connectPin(resetSig2, uid, 'R');
    // PT as Int milliseconds: Time literals are unreliable on SimaticML import.
    const ptMs = Math.max(0, Math.round(getTimerPresetMs(el)));
    this.b.wireOperand(uid, 'PT', this.b.addLiteralAccess('Int', String(ptMs)));
    this.valueOutPin(el, uid, 'ET');
    return this.qSource(el, uid);
  }

  private counter(
    el: ElementNode,
    partName: string,
    pins: Array<[string, Source]>
  ): Source {
    const flowPins = pins.map(([pin, src]) => [pin, this.flowSource(src, `${partName} ${pin}`)] as [string, Source]);
    const db = this.ctx.instanceByElement.get(el);
    const uid = this.b.addPart(partName, {
      version: '1.0',
      instanceDb: db,
      // IEC counters require value_type (TIA V21: counter_type is invalid,
      // value_type missing is an error); PV/CV are Int.
      templates: [{ name: 'value_type', type: 'Type', value: 'Int' }],
    });
    for (const [pin, src] of flowPins) this.b.connectPin(src, uid, pin);
    this.b.wireOperand(uid, 'PV', this.b.addLiteralAccess('Int', String(presetValue(el))));
    this.valueOutPin(el, uid, 'CV');
    if (partName === 'CTUD') {
      // CTUD has QU/QD outputs, no Q pin; both must be wired.
      const out = (el.out || '').trim();
      const quAddr = out && parseBitAddress(out)
        ? out
        : this.b.tempMBit(`${el.type} QU operand (QU pin must be wired for TIA import)`);
      const qdAddr = this.b.tempMBit(`${el.type} QD operand (QD pin must be wired for TIA import)`);
      this.b.wireOutputToOperand(uid, 'QU', this.b.operandAccess(quAddr, { isOutput: true, what: 'QU' }));
      this.b.wireOutputToOperand(uid, 'QD', this.b.operandAccess(qdAddr, { isOutput: true, what: 'QD' }));
      return this.contact(POWERRAIL, quAddr, false);
    }
    return this.qSource(el, uid);
  }

  private unsupported(el: ElementNode, input: Source, detail: string): Source {
    this.b.warn(
      `${el.type} is not supported in the TIA LAD export and was omitted (${detail}); power flow passes through unchanged, so this network must be rebuilt manually in TIA.`,
      { stl: true }
    );
    return input;
  }

  element(el: ElementNode, input: Source, atRail: boolean): Source {
    const b = this.b;
    switch (el.type) {
      case 'NO':
        return this.contact(input, el.address, false);
      case 'NC':
        return this.contact(input, el.address, true);
      case 'NOT': {
        // TIA LAD: only contact operands can be negated and an O box needs
        // at least two inputs, so invert via a temp bit + NC contact.
        const bit = b.tempMBit('signal inverted by NOT');
        this.coil(input, 'Coil', bit);
        return this.contact(POWERRAIL, bit, true);
      }
      case 'COIL':
        return this.coil(input, 'Coil', el.address);
      case 'NCOIL': {
        // Negated coil operand is not allowed in TIA LAD (only contacts);
        // invert via a temp bit + NC contact driving the coil.
        const bit = b.tempMBit('signal inverted by NCOIL');
        this.coil(input, 'Coil', bit);
        const inv = this.contact(POWERRAIL, bit, true);
        return this.coil(inv, 'Coil', el.address);
      }
      case 'SET':
        return this.coil(input, 'SCoil', el.address);
      case 'RESET':
        return this.coil(input, 'RCoil', el.address);
      case 'MID':
        // Midline output: Coil, power continues from its out pin.
        return this.coil(input, 'Coil', el.address);
      case 'SAVE': {
        const out = this.coil(input, 'Coil', 'BR');
        b.warn('SAVE approximated by a coil to a temporary bit standing in for BR.', { stl: true });
        return out;
      }
      case 'P':
      case 'N': {
        let sig = input;
        if ((el.address || '').trim()) {
          // Legacy projects may carry an operand on P/N; AND it first,
          // matching the AWL exporter.
          sig = this.contact(sig, el.address, false);
        }
        b.warn(
          `${el.type} edge approximated with a temporary bit scanned by contact edge logic.`,
          { stl: true }
        );
        return this.seriesEdge(sig, el, el.type === 'P');
      }
      case 'POS_BOX':
      case 'NEG_BOX': {
        b.warn(`${el.type} exported as contact edge logic (PBox/NBox instruction not used).`, { stl: true });
        const sigBit = (el.address || '').trim() || b.tempMBit(`${el.type} signal`);
        // Materialize the enable flow before the edge sub-rungs: feeding
        // the pulse contact from the earlier input part resumes that rung
        // after complete sub-rungs, which TIA V21 rejects ("elements must
        // be sorted according to the current flow", network 10 of the
        // all-74 test, 2026-12-23).
        const enBit = b.tempMBit(`${el.type} enable signal`);
        this.coil(input, 'Coil', enBit);
        const pulse = this.edgePulse(sigBit, b.edgeBitAddr(el), el.type === 'POS_BOX');
        const en = this.contact(POWERRAIL, enBit, false);
        return this.contact(en, pulse, false);
      }
      case 'POS_COIL':
      case 'NEG_COIL': {
        b.warn(
          `${el.type} approximated with a temporary bit, contact edge logic and a coil; verify edge behaviour in TIA.`,
          { stl: true }
        );
        const pulse = this.seriesEdge(input, el, el.type === 'POS_COIL');
        return this.coil(pulse, 'Coil', el.address);
      }
      case 'SR':
      case 'RS': {
        const isSr = el.type === 'SR';
        const primary = this.primaryPin(isSr ? el.pinSRow : el.pinRRow, input, atRail);
        const secondary = this.secondaryPin(isSr ? el.pinRRow : el.pinSRow, el.pin2);
        const qAddr = (el.address || '').trim() || b.tempMBit(`${el.type} Q operand`);
        const primaryFlow = this.flowSource(primary, `${el.type} primary`);
        const secondaryFlow = this.flowSource(secondary, `${el.type} secondary`);
        const uid = b.addPart(isSr ? 'Sr' : 'Rs');
        b.connectPin(primaryFlow, uid, isSr ? 's' : 'r');
        b.connectPin(secondaryFlow, uid, isSr ? 'r1' : 's1');
        b.wireOperand(uid, 'operand', b.operandAccess(qAddr, { isOutput: true, what: `${el.type} Q operand` }));
        b.wireOutputToOperand(uid, 'q', b.operandAccess(qAddr, { isOutput: true, what: `${el.type} Q operand` }));
        b.warn(
          `${el.type} exported as ${isSr ? 'Sr' : 'Rs'} part; pin names (${isSr ? 's/r1/q' : 'r/s1/q'}) are best-effort and must be verified on import.`,
          { stl: true }
        );
        // Downstream power = Q state, read back through a contact.
        return this.contact(POWERRAIL, qAddr, false);
      }

      /* ----- timers ----- */
      case 'TON':
      case 'TOF':
      case 'TP': {
        const inSig = this.primaryPin(el.pinInRow, input, atRail);
        return this.timer(el, el.type, inSig, el.pinRRow, el.pin2);
      }
      case 'S_PULSE':
      case 'S_PEXT':
      case 'S_ODT':
      case 'S_ODTS':
      case 'S_OFFDT':
      case 'SP_COIL':
      case 'SE_COIL':
      case 'SD_COIL':
      case 'SS_COIL':
      case 'SF_COIL': {
        const map: Record<string, string> = {
          S_PULSE: 'TP', SP_COIL: 'TP',
          S_PEXT: 'TP', SE_COIL: 'TP',
          S_ODT: 'TON', SD_COIL: 'TON',
          S_ODTS: 'TONR', SS_COIL: 'TONR',
          S_OFFDT: 'TOF', SF_COIL: 'TOF',
        };
        const partName = map[el.type];
        const isCoil = el.type.endsWith('_COIL');
        const inSig = isCoil ? input : this.primaryPin(el.pinSRow, input, atRail);
        b.warn(
          `S5 timer ${el.type} mapped to IEC ${partName} with an instance DB; S5 BI/BCD outputs are lost${el.type === 'S_PEXT' || el.type === 'SE_COIL' ? ' and TP is not retriggerable like SE' : ''}${partName === 'TONR' ? ' and TONR pin names are best-effort' : ''}.`,
          { stl: true }
        );
        return this.timer(
          el, partName, inSig,
          isCoil ? undefined : el.pinRRow,
          isCoil ? undefined : el.pin2,
          { hasResetPin: partName === 'TONR' }
        );
      }

      /* ----- counters ----- */
      case 'CTU': {
        const cu = this.primaryPin(el.pinInRow, input, atRail);
        const r = this.secondaryPin(el.pinRRow, el.pin2);
        return this.counter(el, 'CTU', [['CU', cu], ['R', r]]);
      }
      case 'CTD': {
        const cd = this.primaryPin(el.pinCDRow, input, atRail);
        const ld = this.secondaryPin(el.pinRRow, el.pin2);
        return this.counter(el, 'CTD', [['CD', cd], ['LD', ld]]);
      }
      case 'S_CU': {
        const cu = this.primaryPin(el.pinInRow, input, atRail);
        const r = this.secondaryPin(el.pinRRow, el.pin2);
        if (this.hasSecondaryLogic(el.pinSRow, el.pinS)) {
          b.warn('S_CU preset-set (S) pin has no CTU equivalent and was omitted.', { stl: true });
        }
        b.warn(
          'S5 counter S_CU approximated with CTU; Q semantics differ (S5: CV > 0, CTU: CV >= PV).',
          { stl: true }
        );
        return this.counter(el, 'CTU', [['CU', cu], ['R', r]]);
      }
      case 'S_CD': {
        const cd = this.primaryPin(el.pinCDRow, input, atRail);
        const ld = this.secondaryPin(el.pinSRow, el.pinS);
        if (this.hasSecondaryLogic(el.pinRRow, el.pin2)) {
          b.warn('S_CD reset (R) pin has no CTD equivalent and was omitted.', { stl: true });
        }
        b.warn(
          'S5 counter S_CD approximated with CTD (S pin wired to LD); Q semantics differ (S5: CV > 0, CTD: CV <= 0).',
          { stl: true }
        );
        return this.counter(el, 'CTD', [['CD', cd], ['LD', ld]]);
      }
      case 'S_CUD': {
        const cu = this.primaryPin(el.pinInRow, input, atRail);
        const cd = this.secondaryPin(el.pinCDRow, el.pinCD);
        const ld = this.secondaryPin(el.pinSRow, el.pinS);
        const r = this.secondaryPin(el.pinRRow, el.pin2);
        b.warn(
          'S5 counter S_CUD approximated with CTUD (pin names best-effort); Q semantics differ (S5: CV > 0, CTUD: CV >= PV).',
          { stl: true }
        );
        return this.counter(el, 'CTUD', [['CU', cu], ['CD', cd], ['R', r], ['LD', ld]]);
      }
      case 'CU_COIL': {
        b.warn('S5 counter coil CU approximated with CTU; Q semantics differ (S5: CV > 0, CTU: CV >= PV).', {
          stl: true,
        });
        return this.counter(el, 'CTU', [['CU', input], ['R', b.falseSource()]]);
      }
      case 'CD_COIL': {
        b.warn('S5 counter coil CD approximated with CTD; Q semantics differ (S5: CV > 0, CTD: CV <= 0).', {
          stl: true,
        });
        return this.counter(el, 'CTD', [['CD', input], ['LD', b.falseSource()]]);
      }
      case 'SC_COIL': {
        b.warn('S5 counter preset coil SC approximated with CTD load (LD); Q semantics differ.', {
          stl: true,
        });
        return this.counter(el, 'CTD', [['CD', b.falseSource()], ['LD', input]]);
      }

      /* ----- comparators ----- */
      case 'CMP_EQ':
      case 'CMP_NE':
      case 'CMP_GT':
      case 'CMP_LT':
      case 'CMP_GE':
      case 'CMP_LE': {
        const partName = {
          CMP_EQ: 'Eq', CMP_NE: 'Ne', CMP_GT: 'Gt',
          CMP_LT: 'Lt', CMP_GE: 'Ge', CMP_LE: 'Le',
        }[el.type];
        const real = isRealToken(el.in1) || isRealToken(el.in2);
        const type = real ? 'Real' : 'Int';
        let en = input;
        const toks: string[] = [];
        for (const tok of [el.in1 || '', el.in2 || '']) {
          const [nextEn, coerced] = this.coerceInput(en, tok, type);
          en = nextEn; toks.push(coerced);
        }
        const pre = this.flowSource(en, `${partName} pre`);
        const uid = b.addPart(partName, {
          templates: [{ name: 'SrcType', type: 'Type', value: type }],
        });
        b.connectPin(pre, uid, 'pre');
        this.numericPin(uid, 'in1', toks[0], real ? 'MD0' : 'MW0', real);
        this.numericPin(uid, 'in2', toks[1], real ? '0.0' : '0', real);
        return { kind: 'pin', uid, name: 'out' };
      }

      /* ----- math ----- */
      case 'ADD_I': case 'SUB_I': case 'MUL_I': case 'DIV_I':
      case 'ADD_R': case 'SUB_R': case 'MUL_R': case 'DIV_R': {
        const partName =
          ({ ADD: 'Add', SUB: 'Sub', MUL: 'Mul', DIV: 'Div' } as Record<string, string>)[
            el.type.slice(0, 3)
          ] ?? 'Add';
        const real = el.type.endsWith('_R');
        // Card only on Add/Mul (see mathBox); typedBox coerces operands.
        return this.mathBox(input, partName as 'Add'|'Sub'|'Mul'|'Div', real,
          el.in1 || '', el.in2 || '', el.out || '');
      }

      /* ----- move / converters / word logic / shifts ----- */
      case 'MOVE':
        return this.moveBox(input, el.in1 || '', el.out || '',
          isRealToken(el.in1) || isRealToken(el.out));
      case 'INV_I':
      case 'NEG_I': {
        const partName = el.type === 'INV_I' ? 'Inv' : 'Neg';
        b.warn(`${el.type} exported as ${partName} part; pin/template names are best-effort.`, {
          stl: true,
        });
        return this.typedBox(input, [[el.in1 || '', 'Int']], el.out || '', 'Int',
          (en, ins, outTok) => this.enEnoBox(en, partName,
            { templates: [{ name: 'SrcType', type: 'Type', value: 'Int' }] },
            (uid) => {
              this.numericPin(uid, 'in', ins[0], 'MW0', false);
              this.numericPin(uid, 'out', outTok, 'MW2', false, true);
            }));
      }
      case 'BCD_I':
      case 'I_BCD': {
        const src = el.type === 'BCD_I' ? 'BCD16' : 'Int';
        const dest = el.type === 'BCD_I' ? 'Int' : 'BCD16';
        b.warn(`${el.type} approximated with Convert ${src} -> ${dest}; verify BCD type names on import.`, {
          stl: true,
        });
        return this.enEnoBox(
          input,
          'Convert',
          {
            templates: [
              { name: 'SrcType', type: 'Type', value: src },
              { name: 'DestType', type: 'Type', value: dest },
            ],
          },
          (uid) => {
            this.numericPin(uid, 'in', el.in1, 'MW0', false, false, src);
            this.numericPin(uid, 'out', el.out, 'MW2', false, true, dest);
          }
        );
      }
      case 'WAND_W':
      case 'WOR_W':
      case 'WXOR_W': {
        const partName = { WAND_W: 'And', WOR_W: 'Or', WXOR_W: 'Xor' }[el.type];
        b.warn(`${el.type} exported as ${partName} word-logic part; pin/template names are best-effort.`, {
          stl: true,
        });
        return this.typedBox(input,
          [[el.in1 || '', 'Word'], [el.in2 || '', 'Word']], el.out || '', 'Word',
          (en, ins, outTok) => this.enEnoBox(en, partName,
            { templates: [
              { name: 'SrcType', type: 'Type', value: 'Word' },
              { name: 'Card', type: 'Cardinality', value: '2' },
            ] },
            (uid) => {
              this.numericPin(uid, 'in1', ins[0], 'MW0', false, false, 'Word');
              this.numericPin(uid, 'in2', ins[1], '1', false, false, 'Word');
              this.numericPin(uid, 'out', outTok, 'MW2', false, true, 'Word');
            }));
      }
      case 'SHL_W':
      case 'SHR_W': {
        const partName = el.type === 'SHL_W' ? 'Shl' : 'Shr';
        b.warn(`${el.type} exported as ${partName} part; pin names (en/eno/in/n/out) are best-effort.`, {
          stl: true,
        });
        return this.typedBox(input,
          [[el.in1 || '', 'Word'], [el.in2 || '', 'Int']], el.out || '', 'Word',
          (en, ins, outTok) => this.enEnoBox(en, partName,
            { templates: [{ name: 'SrcType', type: 'Type', value: 'Word' }] },
            (uid) => {
              this.numericPin(uid, 'in', ins[0], 'MW0', false, false, 'Word');
              this.numericPin(uid, 'n', ins[1], '1', false);
              this.numericPin(uid, 'out', outTok, 'MW2', false, true, 'Word');
            }));
      }

      /* ----- analog ----- */
      // NORM_X/SCALE_X do not exist on S7-300 (Matin's TIA project):
      // both "NormX" and "NORM_X" were rejected ("An instruction with
      // the name 'NORM_X' cannot be found", diagnose 2026-12-23,
      // networks 60/61), and the Limit part fails with "ENO cannot be
      // deactivated" (network 62). SCALE/UNSCALE/LIMIT are therefore
      // built only from parts already proven on his V21: Convert, Sub,
      // Div, Mul, Add, Lt/Gt comparators and Move.
      case 'SCALE':
      case 'UNSCALE': {
        const par = getAnalogParams(el);
        const lo = par.lo ?? 0;
        const hi = par.hi ?? 100;
        const rawMin = par.bipolar ? -27648 : 0;
        const rawMax = 27648;
        const isScale = el.type === 'SCALE';
        b.warn(
          `${el.type} approximated with Convert/Sub/Div/Mul/Add math boxes plus comparator clamping (NORM_X/SCALE_X not available on S7-300); FC105/FC106 RET_VAL error bit${el.address ? ` (${el.address})` : ''} and wire-break hold are not reproduced.`,
          { stl: true }
        );
        if (isScale) {
          // raw Int -> Real: lo + (raw-rawMin)/(rawMax-rawMin)*(hi-lo), clamped to lo..hi band.
          let en: Source = input;
          let rawReal = (el.in1 || '').trim();
          if (!isRealToken(rawReal)) {
            const t = b.tempMd('SCALE raw value as Real');
            en = this.convertBox(en, 'Int', 'Real', rawReal || 'PIW0', t);
            rawReal = t;
          }
          const tShift = b.tempMd('SCALE raw offset');
          en = this.mathBox(en, 'Sub', true, rawReal, String(rawMin), tShift);
          const tFrac = b.tempMd('SCALE fraction');
          en = this.mathBox(en, 'Div', true, tShift, String(rawMax - rawMin), tFrac);
          const tScaled = b.tempMd('SCALE scaled value');
          en = this.mathBox(en, 'Mul', true, tFrac, String(hi - lo), tScaled);
          const tOut = b.tempMd('SCALE result before clamp');
          en = this.mathBox(en, 'Add', true, tScaled, String(lo), tOut);
          const outTok = (el.out || '').trim() || 'MD20';
          if (isRealToken(outTok)) {
            return this.limitClamp(en, tOut, Math.min(lo, hi), Math.max(lo, hi), outTok, true);
          }
          const tClamped = b.tempMd('SCALE clamped result');
          const clamped = this.limitClamp(en, tOut, Math.min(lo, hi), Math.max(lo, hi), tClamped, true);
          return this.convertBox(clamped, 'Real', 'Int', tClamped, outTok);
        }
        // UNSCALE: Real -> raw Int: rawMin + clamp((in-lo)/(hi-lo),0,1)*(rawMax-rawMin).
        let en: Source = input;
        let inReal = (el.in1 || '').trim();
        if (!isRealToken(inReal)) {
          const t = b.tempMd('UNSCALE input as Real');
          en = this.convertBox(en, 'Int', 'Real', inReal || 'MW50', t);
          inReal = t;
        }
        const span = hi - lo === 0 ? 1 : hi - lo;
        const tShift = b.tempMd('UNSCALE input offset');
        en = this.mathBox(en, 'Sub', true, inReal, String(lo), tShift);
        const tFrac = b.tempMd('UNSCALE fraction');
        en = this.mathBox(en, 'Div', true, tShift, String(span), tFrac);
        const tClamped = b.tempMd('UNSCALE clamped fraction');
        en = this.limitClamp(en, tFrac, 0, 1, tClamped, true);
        const tScaled = b.tempMd('UNSCALE scaled raw value');
        en = this.mathBox(en, 'Mul', true, tClamped, String(rawMax - rawMin), tScaled);
        const tRaw = b.tempMd('UNSCALE raw result');
        en = this.mathBox(en, 'Add', true, tScaled, String(rawMin), tRaw);
        const outTok = (el.out || '').trim() || 'PQW0';
        if (isRealToken(outTok)) return this.moveBox(en, tRaw, outTok, true);
        return this.convertBox(en, 'Real', 'Int', tRaw, outTok);
      }
      case 'LIMIT': {
        const par = getAnalogParams(el);
        const mn = par.mn ?? par.lo ?? 0;
        const mx = par.mx ?? par.hi ?? 100;
        const real = isRealToken(el.in1) || isRealToken(el.out);
        b.warn(
          'LIMIT approximated with Move + Lt/Gt comparators (Limit part rejected by TIA V21 on S7-300: ENO cannot be deactivated).',
          { stl: true }
        );
        const inTok = (el.in1 || '').trim() || (real ? 'MD20' : 'MW52');
        const outTok = (el.out || '').trim() || (real ? 'MD24' : 'MW54');
        const type = real ? 'Real' : 'Int';
        return this.typedBox(input, [[inTok, type]], outTok, type,
          (en, ins, out) => this.limitClamp(en, ins[0], mn, mx, out, real));
      }
      case 'FILTER':
      case 'RAMP':
      case 'HYSTERESIS':
      case 'PID':
      case 'AVG':
      case 'TOTALIZER': {
        const par = getAnalogParams(el);
        const detail =
          el.type === 'PID'
            ? `use PID_Compact/CONT_C in TIA; simulator params GAIN=${par.kp ?? 1} TI_MS=${par.tiMs ?? 0} TD_MS=${par.tdMs ?? 0} SP=${el.in1 ?? ''} PV=${el.in2 ?? ''} OUT=${el.out ?? ''}`
            : el.type === 'FILTER'
              ? `first-order lag TAU_MS=${par.tauMs ?? 1000} IN=${el.in1 ?? ''} OUT=${el.out ?? ''}`
              : el.type === 'RAMP'
                ? `rate up=${par.rateUp ?? 10}/s down=${par.rateDown ?? 10}/s IN=${el.in1 ?? ''} OUT=${el.out ?? ''}`
                : el.type === 'HYSTERESIS'
                  ? `on>=${par.hi ?? 80} off<=${par.lo ?? 20} IN=${el.in1 ?? ''} Q=${el.address ?? ''}`
                  : el.type === 'AVG'
                    ? `moving average N=${par.samples ?? 10} IN=${el.in1 ?? ''} OUT=${el.out ?? ''}`
                    : `totalizer per ${par.unit ?? 'h'} IN=${el.in1 ?? ''} OUT=${el.out ?? ''}`;
        return this.unsupported(el, input, detail);
      }

      /* ----- jumps ----- */
      case 'JMP':
      case 'JMPN':
      case 'LBL':
        return this.unsupported(
          el,
          input,
          `jump/label "${el.address || ''}" has no verified SimaticML LAD representation in this exporter`
        );

      default: {
        const exhaustive: never = el.type;
        return this.unsupported(el, input, `unknown element type ${String(exhaustive)}`);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Document assembly                                                   */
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

export function generateTiaLadXmlExport(project: AwlExportProject): LadXmlExportResult {
  const networks = extractNetworks(project);
  const ctx = buildGlobalCtx(networks);

  // Hex object IDs for Document-level objects (OB, texts, compile units).
  let nextObjectId = 1; // OB itself is ID="0"
  const objectId = () => (nextObjectId++).toString(16).toUpperCase();

  const multilingualText = (compositionName: string, text: string): string => {
    const id = objectId();
    const itemId = objectId();
    return [
      `<MultilingualText ID="${id}" CompositionName="${compositionName}">`,
      '  <ObjectList>',
      `    <MultilingualTextItem ID="${itemId}" CompositionName="Items">`,
      '      <AttributeList>',
      '        <Culture>en-US</Culture>',
      `        <Text>${escText(text)}</Text>`,
      '      </AttributeList>',
      '    </MultilingualTextItem>',
      '  </ObjectList>',
      '</MultilingualText>',
    ].join('\n');
  };

  const effectiveNetworks: Network[] =
    networks.length > 0
      ? networks
      : [{ id: 'empty', title: 'Network 1', comment: '', nodes: [] }];

  const compileUnits: string[] = [];

  effectiveNetworks.forEach((net, idx) => {
    const networkNumber = idx + 1;
    const builder = new NetworkBuilder(ctx, networkNumber);
    const compiler = new Compiler(builder, ctx);
    if (net.nodes.length > 0) {
      builder.terminateRung(compiler.series(net.nodes, POWERRAIL, true));
    }

    // Prerequisite warnings (do not flag the network as STL by themselves).
    if (builder.instanceDbsUsed.size > 0) {
      builder.warn(
        `Instance DB(s) ${Array.from(builder.instanceDbsUsed).join(', ')} are created automatically by the TiaLadderImport tool before import; if importing another way, create them in the TIA GUI first.`
      );
    }
    if (builder.absoluteUsed) {
      builder.warn(
        'Absolute operands are exported as symbolic tags (Q0_1 = %Q0.1, MW10 = %MW10); the TiaLadderImport tool creates the PLC tags automatically before importing.'
      );
    }

    const flgNet = builder.buildFlgNet();
    const title = (net.title || '').trim() || `Network ${networkNumber}`;
    const commentParts: string[] = [];
    if ((net.comment || '').trim()) commentParts.push(net.comment.trim());
    if (builder.messages.length > 0) {
      commentParts.push(
        `LAD XML export notes for network ${networkNumber}:\n` +
          builder.messages.map((m) => `- ${m}`).join('\n')
      );
    }
    const comment = commentParts.join('\n');

    const cuId = objectId();
    compileUnits.push(
      [
        `<SW.Blocks.CompileUnit ID="${cuId}" CompositionName="CompileUnits">`,
        '  <AttributeList>',
        '    <NetworkSource>',
        indent(flgNet, 6),
        '    </NetworkSource>',
        '    <ProgrammingLanguage>LAD</ProgrammingLanguage>',
        '  </AttributeList>',
        '  <ObjectList>',
        indent(multilingualText('Title', title), 4),
        indent(multilingualText('Comment', comment), 4),
        '  </ObjectList>',
        '</SW.Blocks.CompileUnit>',
      ].join('\n')
    );
  });

  const obCommentParts: string[] = [
    `Generated by SIMATIC LAD Studio from project "${project.name || 'simatic-lad-project'}". Importing replaces the existing Main (OB1); keep a backup.`,
  ];
  if (ctx.instanceDbs.length > 0) {
    obCommentParts.push(
      `Instance DBs (created automatically by the TiaLadderImport tool; otherwise create in the TIA GUI): ${ctx.instanceDbs.join(', ')}.`
    );
  }
  obCommentParts.push(
    'Absolute operands are symbolic tags (Q0_1 = %Q0.1); import with TiaLadderImport so the PLC tags are created, or create them manually.'
  );
  if (ctx.unsupported.length > 0) {
    obCommentParts.push(
      'Networks with unsupported/approximated elements carry details in their network comments; review them after import.'
    );
  }

  // A ProgramCycle OB has no call parameters: TIA V21 rejects Input/Output/
  // InOut sections on it ("Section 'Output' is not valid for this block").
  // Only Temp and Constant are valid interface sections for this block.
  const sections = ['Temp', 'Constant']
    .map((name) => `            <Section Name="${name}" />`)
    .join('\n');

  const content = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<Document>',
    '  <Engineering version="V21" />',
    '  <SW.Blocks.OB ID="0">',
    '    <AttributeList>',
    '      <AutoNumber>false</AutoNumber>',
    '      <Interface>',
    '        <Sections xmlns="http://www.siemens.com/automation/Openness/SW/Interface/v5">',
    sections,
    '        </Sections>',
    '      </Interface>',
    '      <MemoryLayout>Optimized</MemoryLayout>',
    '      <Name>Main</Name>',
    // Namespace is mandatory in SimaticML import since TIA V18 (empty for
    // blocks outside a software unit); V21 rejects the file without it.
    '      <Namespace />',
    '      <Number>1</Number>',
    '      <ProgrammingLanguage>LAD</ProgrammingLanguage>',
    '      <SecondaryType>ProgramCycle</SecondaryType>',
    '    </AttributeList>',
    '    <ObjectList>',
    indent(multilingualText('Title', 'Main'), 6),
    indent(multilingualText('Comment', obCommentParts.join('\n')), 6),
    ...compileUnits.map((cu) => indent(cu, 6)),
    '    </ObjectList>',
    '  </SW.Blocks.OB>',
    '</Document>',
    '',
  ].join('\n');

  return {
    content,
    filename: sanitizeLadXmlFilename(project.name),
    unsupported: ctx.unsupported,
    stlNetworks: Array.from(ctx.stlNetworkSet).sort((a, b) => a - b),
    instanceDbs: ctx.instanceDbs,
  };
}
