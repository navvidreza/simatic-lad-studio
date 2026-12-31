export type ElementType =
  // Bit logic contacts & coils (existing + missing from v11 reference)
  | 'NO'
  | 'NC'
  | 'NOT'
  | 'P'
  | 'N'
  | 'COIL'
  | 'NCOIL'
  | 'SET'
  | 'RESET'
  | 'MID'
  | 'POS_COIL'
  | 'NEG_COIL'
  | 'SAVE'
  | 'POS_BOX'
  | 'NEG_BOX'
  | 'SR'
  | 'RS'
  // Classic S5 Timers (boxes & coils)
  | 'S_PULSE'
  | 'S_PEXT'
  | 'S_ODT'
  | 'S_ODTS'
  | 'S_OFFDT'
  | 'SP_COIL'
  | 'SE_COIL'
  | 'SD_COIL'
  | 'SS_COIL'
  | 'SF_COIL'
  // IEC Timers
  | 'TON'
  | 'TOF'
  | 'TP'
  // Classic S5 Counters (boxes & coils)
  | 'S_CU'
  | 'S_CD'
  | 'S_CUD'
  | 'SC_COIL'
  | 'CU_COIL'
  | 'CD_COIL'
  // IEC Counters
  | 'CTU'
  | 'CTD'
  // Comparators (INT)
  | 'CMP_EQ'
  | 'CMP_NE'
  | 'CMP_GT'
  | 'CMP_LT'
  | 'CMP_GE'
  | 'CMP_LE'
  // Converters
  | 'INV_I'
  | 'NEG_I'
  | 'BCD_I'
  | 'I_BCD'
  // Math Integer
  | 'ADD_I'
  | 'SUB_I'
  | 'MUL_I'
  | 'DIV_I'
  // Math Real
  | 'ADD_R'
  | 'SUB_R'
  | 'MUL_R'
  | 'DIV_R'
  // Move & Word Logic / Shift
  | 'MOVE'
  | 'WAND_W'
  | 'WOR_W'
  | 'WXOR_W'
  | 'SHL_W'
  | 'SHR_W'
  // Analog function blocks (EN = rung power flow, ENO = power out)
  | 'SCALE' // FC105 raw INT -> REAL
  | 'UNSCALE' // FC106 REAL -> raw INT
  | 'LIMIT'
  | 'FILTER' // first-order lag (PT1)
  | 'RAMP'
  | 'HYSTERESIS'
  | 'PID' // CONT_C style
  | 'AVG' // moving average
  | 'TOTALIZER'
  // Jump / Label
  | 'JMP'
  | 'JMPN'
  | 'LBL';

export type InstructionCategory =
  | 'bit'
  | 'timers'
  | 'counters'
  | 'compare'
  | 'math'
  | 'analog'
  | 'move_jump';

/**
 * Parameters for analog FBs, stored on the element so they persist with the
 * project JSON. Every field is optional: the engine merges in
 * `defaultAnalogParams(type)` (plcEngine) for anything missing, so partial /
 * older saved elements keep working. Which fields each type uses:
 *  - SCALE:     lo (LO_LIM), hi (HI_LIM), bipolar
 *  - UNSCALE:   lo (LO_LIM), hi (HI_LIM), bipolar
 *  - LIMIT:     mn, mx (fall back to lo/hi when mn/mx are absent)
 *  - FILTER:    tauMs (time constant, ms; <= 0 means pass-through)
 *  - RAMP:      rateUp, rateDown (engineering units per second)
 *  - HYSTERESIS: hi (switch-on threshold), lo (switch-off threshold)
 *  - PID:       kp (GAIN), tiMs (integral time, ms; 0 = I off),
 *               tdMs (derivative time, ms; 0 = D off), lo/hi (output limits,
 *               default 0..100 %), manual + manualValue (MAN_ON / MAN)
 *  - AVG:       samples (ring-buffer length N)
 *  - TOTALIZER: unit (flow input is per 'h' | 'min' | 's'), resetAddr
 *               (optional bit operand, e.g. I0.2; while 1 the total is 0)
 * Operand convention for analog boxes (same in1/in2/out fields as math boxes):
 *  - in1 = primary numeric input (SCALE: raw PIWn/MWn, PID: SP, others: IN)
 *  - in2 = PID only: PV operand
 *  - out = numeric output operand (MWn/MDn word slot, or PQWn for UNSCALE);
 *          HYSTERESIS has no numeric out, its bit Q is `address`.
 *  - address = status bit for SCALE/UNSCALE (RET_VAL error bit, 1 = error)
 *          and bit output Q for HYSTERESIS; '' for the other analog FBs.
 */
export interface AnalogParams {
  lo?: number;
  hi?: number;
  mn?: number;
  mx?: number;
  bipolar?: boolean;
  tauMs?: number;
  rateUp?: number;
  rateDown?: number;
  kp?: number;
  tiMs?: number;
  tdMs?: number;
  manual?: boolean;
  manualValue?: number;
  samples?: number;
  unit?: 'h' | 'min' | 's';
  resetAddr?: string;
}

/** Per-instance runtime state of one analog FB, keyed by element id in PlcMemory.analog. */
export interface AnalogState {
  /** FILTER/RAMP current output, AVG current average, PID last output */
  value: number;
  /** PID integral accumulator (error * seconds) */
  integral: number;
  /** PID previous PV (derivative on PV) */
  prevPv: number;
  /** AVG ring buffer (oldest first) */
  buffer: number[];
  /** TOTALIZER accumulated total */
  total: number;
  /** HYSTERESIS bit output state */
  q: boolean;
  /** SCALE/UNSCALE error (RET_VAL) state of the last enabled scan */
  error: boolean;
  /** True once the block has run enabled at least once (PID prevPv seeding) */
  initialized: boolean;
}

export interface Pin2Config {
  contactType: 'NO' | 'NC';
  address: string;
}

export interface ElementNode {
  id: string;
  kind: 'ELEMENT';
  type: ElementType;
  /** Primary operand address: I0.0, Q0.0, M0.0, T0..T15, C0..C15, BR, or jump label LBL1 */
  address: string;
  /** Edge memory bit for P / N / POS_COIL / NEG_COIL / POS_BOX / NEG_BOX, e.g., M1.0 */
  edgeBit?: string;
  /** Secondary input pin: R1 for SR, S1 for RS, R for S5 timers/counters & CTU, LD for CTD */
  pin2?: Pin2Config;
  /** Set (S) preset pin for classic S5 counters S_CU / S_CD / S_CUD */
  pinS?: Pin2Config;
  /** Count-Down (CD) pin for S_CUD */
  pinCD?: Pin2Config;
  /** S5Time string (e.g. S5T#3S, S5T#500MS) for S5 & IEC timers */
  tv?: string;
  /** Legacy/numeric preset time in milliseconds for TON/TOF/TP compatibility */
  presetMs?: number;
  /** Preset value (0..999) for counters S_CU/S_CD/S_CUD/SC_COIL/CU_COIL/CD_COIL/CTU/CTD */
  presetValue?: number;
  /** Word/numeric operands for Compare, Convert, Math, MOVE, Word Logic, Shift & Analog FBs */
  in1?: string;
  in2?: string;
  out?: string;
  /** Analog FB parameters (SCALE/UNSCALE/LIMIT/FILTER/RAMP/HYSTERESIS/PID/AVG/TOTALIZER) */
  analog?: AnalogParams;
  /** Full editable ladder row driving primary input pin (IN for IEC timers, CU for S_CU/S_CUD/CTU) */
  pinInRow?: LadderNode[];
  /** Full editable ladder row driving the Set / Start (S / S1) pin of flip-flops, S5 timers & S5 counters */
  pinSRow?: LadderNode[];
  /** Full editable ladder row driving the Reset / Load (R / R1 / LD) pin of flip-flops, timers & counters */
  pinRRow?: LadderNode[];
  /** Full editable ladder row driving the Count-Down (CD) pin of S_CD / S_CUD / CTD */
  pinCDRow?: LadderNode[];
}

export type BranchCloseMode = 'open' | 'after_node' | 'before_output' | 'pin' | 'end';

export interface BranchClosingOption {
  id: string;
  splitCount: number;
  closeMode: Exclude<BranchCloseMode, 'open'>;
  closeTargetId?: string;
  label: string;
  shortLabel: string;
  detail: string;
  isCurrent: boolean;
}

export interface BranchNode {
  id: string;
  kind: 'BRANCH';
  /** Array of parallel branches; branches[0] is the main path, branches[1..] are parallel legs */
  branches: LadderNode[][];
  /**
   * Whether the parallel branch legs are closed back into the main rung/pin row.
   * Newly created F8 branches start open (`false`); legacy branches migrate to `true`.
   */
  closed?: boolean;
  /** Stored per-branch closing mode */
  closeMode?: BranchCloseMode;
  /** ID of the element at the closing point (for persistence and tracking) */
  closeTargetId?: string;
  /** Stored human-readable label for where this branch closes (e.g. "after I0.1", "at Q0.0", "at R pin") */
  closeLabel?: string;
}

export type LadderNode = ElementNode | BranchNode;

export interface Network {
  id: string;
  title: string;
  comment: string;
  nodes: LadderNode[];
}

export interface TimerRuntime {
  inPrev: boolean;
  etMs: number;
  ptMs: number;
  q: boolean;
  running: boolean;
  latched: boolean;
}

export interface CounterRuntime {
  cuPrev: boolean;
  cdPrev: boolean;
  sPrev: boolean;
  cv: number;
  pv: number;
  q: boolean;
}

export interface PlcMemory {
  inputs: Record<string, boolean>;
  outputs: Record<string, boolean>;
  markers: Record<string, boolean>;
  /** Binary Result (BR) status bit written by SAVE and readable by contacts */
  br: boolean;
  /** Word / Real memory registers MW0, MW2, ... REAL values are stored as plain
   * JS numbers in this same map (MWn and MDn are separate slots, no byte overlap). */
  words: Record<string, number>;
  /** Analog Input Word IW0 / PIW0 / AIW0 (legacy single channel, raw counts) */
  ai0: number;
  /**
   * Raw analog input counts by channel address: { PIW0, PIW2, ... }.
   * PIW0 falls back to `ai0` when no explicit PIW0 entry exists, so the
   * legacy ai0 slider keeps driving PIW0. Writing an explicit PIW0 entry
   * (see setAnalogInput in plcEngine) takes precedence and syncs ai0.
   */
  ai: Record<string, number>;
  /** Raw analog output counts written by UNSCALE etc.: { PQW0, PQW2, ... } */
  aq: Record<string, number>;
  /** Per-instance analog FB state, keyed by element id */
  analog: Record<string, AnalogState>;
  edgeFlags: Record<string, boolean>;
  timers: Record<string, TimerRuntime>;
  counters: Record<string, CounterRuntime>;
}

export interface NodePowerState {
  powerIn: boolean;
  powerOut: boolean;
  pinInPower?: boolean;
  pin2Power?: boolean;
  pinSPower?: boolean;
  pinRPower?: boolean;
  pinCDPower?: boolean;
  active?: boolean;
  etMs?: number;
  ptMs?: number;
  cv?: number;
  outVal?: number;
  in1Val?: number;
  in2Val?: number;
  /** Analog FB error state (SCALE/UNSCALE RET_VAL bit) for display */
  error?: boolean;
}

export interface EvaluationResult {
  memory: PlcMemory;
  nodePower: Record<string, NodePowerState>;
  /** Power state exiting each branch leg: key = `${branchId}:${legIndex}` */
  branchLegPower: Record<string, { powerIn: boolean; powerOut: boolean }>;
  networkPowerOut: Record<string, boolean>;
  divZero?: boolean;
  jumpLoop?: boolean;
}

export type BoxPinKey = 'IN' | 'S' | 'R' | 'CU' | 'CD' | 'LD';

/** Backwards-compatible alias for multi-pin box pin identifiers */
export type FlipFlopPin = BoxPinKey;

export interface SelectionTarget {
  networkId: string;
  nodeId: string | null;
  /** When targeting a specific empty branch leg or branch endpoint */
  branchId?: string;
  legIndex?: number;
  /** True when the user tapped the branch's endpoint/join handle directly */
  isBranchEnd?: boolean;
  /** When targeting a multi-pin box's pin row directly (or an element/empty branch inside it) */
  pinOwnerId?: string;
  pinName?: BoxPinKey;
}

export type BottomTab = 'instructions' | 'io' | 'edit' | 'hardware' | 'menu' | 'ai';

export type InputSwitchMode = 'latch' | 'momentary';

export type SchematicTheme = 'dark' | 'light';

export interface ProjectSnapshot {
  networks: Network[];
  symbols: Record<string, string>;
  words?: Record<string, number>;
  customIO?: string[];
}

export interface PresetProgram {
  id: string;
  name: string;
  summary: string;
  networks: Network[];
  symbols: Record<string, string>;
  words?: Record<string, number>;
}

export type RuleSeverity = 'error' | 'warning' | 'info';

export interface RuleViolation {
  id: string;
  networkId: string;
  networkIndex: number;
  networkTitle: string;
  nodeId?: string;
  ruleCode: string;
  severity: RuleSeverity;
  title: string;
  message: string;
  sourceRef: string;
}

export interface SavedProjectRecord {
  id: string;
  name: string;
  updatedAt: number;
  snapshot: ProjectSnapshot;
}

export interface PendingSignupRecord {
  fullName: string;
  gmail: string;
  isVip: boolean;
  // 'pending_verification': legacy local-only sign-up (no server).
  // 'pending_approval': server sign-up received, waiting for Navid's approval.
  status: 'pending_verification' | 'pending_approval';
  createdAt: number;
}

export interface LocalAccountRecord {
  id: string;
  fullName: string;
  gmail: string;
  saltHex: string;
  hashHex: string;
  isVip: boolean;
  status: 'pending_verification';
  createdAt: number;
}

export type ProfileChangeRequestStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';

export interface ProfileChangeRequest {
  id: string;
  requestedUsername: string | null;
  requestedGmail: string | null;
  currentUsername: string;
  currentGmail: string | null;
  status: ProfileChangeRequestStatus;
  rejectionReason: string | null;
  createdAt: number;
  decidedAt: number | null;
}

export interface AuthSession {
  username: string;
  accountKey: string;
  token: string;
  isVip: boolean;
  fullName?: string;
  gmail?: string | null;
  phone?: string | null;
  vipRequested?: boolean;
  vipRequestedAt?: number | null;
  status?: string;
  expiresAt?: number | null;
  isBuiltinAdmin?: boolean;
  profileChangeRequest?: ProfileChangeRequest | null;
  /** Server-side trial claim (ms epoch) from login / /api/auth/me. Display
   *  cache only — VIP exports re-verify via GET /api/entitlement. */
  trialStartedAt?: number | null;
  trialExpiresAt?: number | null;
  effectiveVip?: boolean;
}

/** GET /api/entitlement (and POST /api/trial/start) response: the server
 *  authority for VIP/trial state. */
export interface ServerEntitlement {
  isVip: boolean;
  isAdmin: boolean;
  isBuiltinAdmin?: boolean;
  effectiveVip: boolean;
  source: 'permanent' | 'trial' | 'none';
  trialUsed: boolean;
  trialActive: boolean;
  trialExpired: boolean;
  trialStartedAt: number | null;
  trialExpiresAt: number | null;
  remainingDays: number;
  remainingMs: number;
  serverTime?: number;
}

export type SimSpeed = 0.25 | 0.5 | 1 | 2;

export interface IoHistoryEntry {
  id: string;
  timestamp: number;
  timeLabel: string;
  address: string;
  symbol?: string;
  kind: 'I' | 'Q';
  prevValue: boolean;
  nextValue: boolean;
  source: 'run' | 'step';
}

export interface VipTrialRecord {
  startedAt: number;
  expiresAt: number;
}

export interface VipAccessStatus {
  effectiveVip: boolean;
  source: 'permanent' | 'trial' | 'none';
  trialUsed: boolean;
  trialActive: boolean;
  trialExpired: boolean;
  trialStartedAt: number | null;
  trialExpiresAt: number | null;
  remainingDays: number;
  remainingMs: number;
}
