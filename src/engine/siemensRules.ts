import {
  ElementNode,
  ElementType,
  LadderNode,
  Network,
  RuleViolation,
  SelectionTarget,
} from '../types/plc';
import {
  ALL_PIN_FIELDS,
  ANALOG_TYPES,
  IEC_COUNTER_TYPES,
  IEC_TIMER_TYPES,
  S5_COUNTER_BOX_TYPES,
  S5_TIMER_BOX_TYPES,
  findBranchById,
  findPinContext,
  getAnalogParams,
  getBoxPinField,
  isBlockType,
  isCoilType,
  normalizeAddress,
  parseBitAddress,
} from './plcEngine';

const SRC_USE_ELEMENTS = "TIA Portal Info System V21: 'Rules for the use of LAD elements'";
const SRC_BRANCHES = "TIA Portal Info System V21: 'Rules for branches in LAD'";
const SRC_PROHIBITED = "TIA Portal Info System V21: 'Prohibited interconnections in LAD'";
const SRC_S7_300 = 'LAD for S7-300/400 Reference Manual (A5E00706949-01)';
const SRC_S7_1200 = 'S7-1200 System Manual Collection';
const SRC_SIMATIC_LAD_STL = 'SIMATIC Manager LAD/STL compatibility';

const IEC_TIMER_COUNTER_BOX_TYPES = new Set<ElementType>([
  ...IEC_TIMER_TYPES,
  ...IEC_COUNTER_TYPES,
]);

const S5_TIMER_COUNTER_BOX_TYPES = new Set<ElementType>([
  ...S5_TIMER_BOX_TYPES,
  ...S5_COUNTER_BOX_TYPES,
]);

const END_ONLY_CLASSIC_COILS = new Set<ElementType>([
  'SET',
  'RESET',
  'SP_COIL',
  'SE_COIL',
  'SD_COIL',
  'SS_COIL',
  'SF_COIL',
  'SC_COIL',
  'CU_COIL',
  'CD_COIL',
]);

const PLAIN_COILS = new Set<ElementType>(['COIL', 'NCOIL']);

const MID_ALLOWED_COILS = new Set<ElementType>(['MID', 'SAVE']);

const EDGE_RLO_TYPES = new Set<ElementType>(['P', 'N']);

const EDGE_NON_TERMINAL_TYPES = new Set<ElementType>(['P', 'N', 'POS_BOX', 'NEG_BOX']);

const COMPARATOR_TYPES = new Set<ElementType>([
  'CMP_EQ',
  'CMP_NE',
  'CMP_GT',
  'CMP_LT',
  'CMP_GE',
  'CMP_LE',
]);

const JUMP_TYPES = new Set<ElementType>(['JMP', 'JMPN']);

/** Coils that assign (overwrite) a bit address on every scan where duplicate writes overwrite earlier ones */
const ASSIGNING_COIL_TYPES = new Set<ElementType>([
  'COIL',
  'NCOIL',
  'POS_COIL',
  'NEG_COIL',
  'MID',
]);

export function isOutputElementType(type: ElementType): boolean {
  if (isCoilType(type)) return true;
  if (
    COMPARATOR_TYPES.has(type) ||
    type === 'POS_BOX' ||
    type === 'NEG_BOX' ||
    type === 'NO' ||
    type === 'NC' ||
    type === 'NOT' ||
    type === 'P' ||
    type === 'N' ||
    type === 'LBL'
  ) {
    return false;
  }
  return isBlockType(type);
}

/**
 * Valid network terminators per Siemens LAD Rule 1:
 * Every network must terminate with a coil or an output box —
 * NOT a comparator box, NOT a P/N edge-detection instruction, NOT a midline output (#).
 */
export function isValidNetworkTerminatorType(type: ElementType): boolean {
  if (COMPARATOR_TYPES.has(type)) return false;
  if (EDGE_NON_TERMINAL_TYPES.has(type)) return false;
  if (type === 'MID') return false;
  if (type === 'NO' || type === 'NC' || type === 'NOT' || type === 'LBL') return false;
  if (isCoilType(type)) return true; // includes COIL, NCOIL, SET, RESET, SAVE, S5 timer/counter coils, JMP, JMPN
  return isBlockType(type);
}

function terminatesProperly(nodes: LadderNode[]): {
  ok: boolean;
  badNode?: ElementNode;
  reason?: string;
} {
  if (nodes.length === 0) return { ok: true };
  const last = nodes[nodes.length - 1];
  if (last.kind === 'ELEMENT') {
    if (isValidNetworkTerminatorType(last.type)) return { ok: true };
    if (COMPARATOR_TYPES.has(last.type)) {
      return {
        ok: false,
        badNode: last,
        reason: `Network ends with comparator box ${last.type}; comparators cannot terminate a LAD network.`,
      };
    }
    if (EDGE_NON_TERMINAL_TYPES.has(last.type)) {
      return {
        ok: false,
        badNode: last,
        reason: `Network ends with edge-detection instruction ${last.type}; edge instructions cannot terminate a LAD network.`,
      };
    }
    if (last.type === 'MID') {
      return {
        ok: false,
        badNode: last,
        reason: 'Network ends with midline output (#); every network must terminate with a coil or box.',
      };
    }
    return {
      ok: false,
      badNode: last,
      reason: `Network ends with ${last.type}; every network must terminate with a coil or output box.`,
    };
  }

  // Last node is a BRANCH: every non-empty leg must terminate with a valid coil or box
  const nonEmptyLegs = last.branches.filter((leg) => leg.length > 0);
  if (nonEmptyLegs.length === 0) {
    // Empty branch alone is allowed ("Do NOT forbid empty branches as a Siemens rule")
    return { ok: true };
  }
  for (const leg of nonEmptyLegs) {
    const legCheck = terminatesProperly(leg);
    if (!legCheck.ok) return legCheck;
  }
  return { ok: true };
}

/**
 * Finds timer/counter boxes that sit at the end of a network (or a network-ending branch leg)
 * with no following coil/logic and no connected Q output bit.
 * Timer/counter COIL elements (SP_COIL..SF_COIL, CU_COIL, CD_COIL, SC_COIL) are outputs
 * themselves and are intentionally excluded.
 */
function findTrailingUnconnectedTimerCounterBoxes(nodes: LadderNode[]): ElementNode[] {
  if (nodes.length === 0) return [];
  const last = nodes[nodes.length - 1];
  if (last.kind === 'ELEMENT') {
    if (IEC_TIMER_COUNTER_BOX_TYPES.has(last.type)) {
      const hasConnectedQ = Boolean(last.out && parseBitAddress(last.out));
      return hasConnectedQ ? [] : [last];
    }
    if (S5_TIMER_COUNTER_BOX_TYPES.has(last.type)) {
      return [last];
    }
    return [];
  }
  const nonEmptyLegs = last.branches.filter((leg) => leg.length > 0);
  const found: ElementNode[] = [];
  for (const leg of nonEmptyLegs) {
    found.push(...findTrailingUnconnectedTimerCounterBoxes(leg));
  }
  return found;
}

export interface ProgramValidationSummary {
  violations: RuleViolation[];
  byNetwork: Record<string, RuleViolation[]>;
  errorCountByNetwork: Record<string, number>;
  warningCountByNetwork: Record<string, number>;
  infoCountByNetwork: Record<string, number>;
  totalErrors: number;
  totalWarnings: number;
  totalInfos: number;
}

export function validateProgramRules(networks: Network[]): ProgramValidationSummary {
  const violations: RuleViolation[] = [];
  let seq = 0;

  // Track coil assignments across all networks for info note ("last write wins in scan order")
  const coilWritesByAddr = new Map<
    string,
    Array<{ networkId: string; networkIndex: number; networkTitle: string; nodeId: string }>
  >();

  networks.forEach((net, netIdx) => {
    const netTitle = net.title || `Network ${netIdx + 1}`;
    const addIssue = (
      issue: Omit<RuleViolation, 'id' | 'networkId' | 'networkIndex' | 'networkTitle'>
    ) => {
      seq += 1;
      violations.push({
        id: `rule_${net.id}_${seq}`,
        networkId: net.id,
        networkIndex: netIdx,
        networkTitle: netTitle,
        ...issue,
      });
    };

    // Counters for network-wide rules
    let outputCount = 0;
    let jumpCount = 0;
    let labelCount = 0;

    // Rule 1: Network termination (when network has elements)
    if (net.nodes.length > 0) {
      const term = terminatesProperly(net.nodes);
      if (!term.ok) {
        addIssue({
          ruleCode: 'R1',
          severity: 'error',
          nodeId: term.badNode?.id,
          title: 'Invalid network termination',
          message:
            term.reason ||
            'Every network must terminate with a coil or box (not a comparator, P/N edge, or midline output).',
          sourceRef: `${SRC_USE_ELEMENTS}; ${SRC_S7_300}`,
        });
      }

      // Warning: Network ends with a timer/counter box whose Q output is unconnected
      // (non-blocking warning; in SIMATIC Manager such a network may stay STL)
      const trailingUnconnectedBoxes = findTrailingUnconnectedTimerCounterBoxes(net.nodes);
      for (const box of trailingUnconnectedBoxes) {
        addIssue({
          ruleCode: 'W_TC_Q',
          severity: 'warning',
          nodeId: box.id,
          title: 'Timer/counter Q output unconnected',
          message:
            'Network ends with a timer/counter box whose Q output is not connected — connect Q to a coil/output; in SIMATIC Manager this network may stay STL.',
          sourceRef: SRC_SIMATIC_LAD_STL,
        });
      }
    }

    const inspectSeries = (
      nodes: LadderNode[],
      opts: { atRail: boolean; insideBranch: boolean; insidePinRow: boolean }
    ) => {
      let currentAtRail = opts.atRail;

      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const isLastInSeries = i === nodes.length - 1;
        const nextNode = i + 1 < nodes.length ? nodes[i + 1] : null;

        if (node.kind === 'ELEMENT') {
          const t = node.type;
          const addr = normalizeAddress(node.address);

          if (isOutputElementType(t)) outputCount += 1;
          if (JUMP_TYPES.has(t)) jumpCount += 1;
          if (t === 'LBL') labelCount += 1;

          // Collect assigning coils for duplicate-address info note (never an error)
          if (ASSIGNING_COIL_TYPES.has(t) && addr) {
            const list = coilWritesByAddr.get(addr) ?? [];
            list.push({
              networkId: net.id,
              networkIndex: netIdx,
              networkTitle: netTitle,
              nodeId: node.id,
            });
            coilWritesByAddr.set(addr, list);
          }


          // Analog FB operand/parameter sanity (warnings only: analog boxes
          // are valid output boxes / network terminators via isBlockType)
          if (ANALOG_TYPES.includes(t)) {
            const par = getAnalogParams(node);
            const numOperand = /^[+-]?(\d+(\.\d*)?|\.\d+)(E[+-]?\d+)?$|^(MW|MD|PIW|PQW|IW|QW|AIW|AQW)\d+$/;
            const warnAnalog = (title: string, message: string) =>
              addIssue({
                ruleCode: 'W_ANALOG',
                severity: 'warning',
                nodeId: node.id,
                title,
                message,
                sourceRef: 'Analog FB operand check (SCALE FC105 / UNSCALE FC106 / CONT_C)',
              });
            const in1 = normalizeAddress(node.in1 || '');
            if (!in1 || !numOperand.test(in1)) {
              warnAnalog(
                `${t} input operand`,
                `${t} input "${node.in1 || ''}" is not a numeric operand (PIWn, MWn/MDn or a number).`
              );
            }
            if (t === 'PID') {
              const in2 = normalizeAddress(node.in2 || '');
              if (!in2 || !numOperand.test(in2)) {
                warnAnalog(
                  'PID PV operand',
                  `PID PV input "${node.in2 || ''}" is not a numeric operand (MWn/MDn or a number).`
                );
              }
            }
            if (t !== 'HYSTERESIS') {
              const out = normalizeAddress(node.out || '');
              if (!out || !/^(MW|MD|PQW|QW|AQW)\d+$/.test(out)) {
                warnAnalog(
                  `${t} output operand`,
                  `${t} output "${node.out || ''}" should be a writable word operand (MWn/MDn${t === 'UNSCALE' ? ' or PQWn' : ''}).`
                );
              }
            }
            if (
              (t === 'SCALE' || t === 'UNSCALE' || t === 'HYSTERESIS') &&
              addr &&
              !parseBitAddress(addr)
            ) {
              warnAnalog(
                `${t} status bit`,
                `${t} status/Q bit "${addr}" is not a bit address (e.g. M10.0).`
              );
            }
            if ((t === 'SCALE' || t === 'UNSCALE') && (par.lo ?? 0) === (par.hi ?? 100)) {
              warnAnalog(`${t} limits`, `${t} LO_LIM equals HI_LIM; the output cannot scale.`);
            }
            if (t === 'LIMIT' && (par.mn ?? par.lo ?? 0) > (par.mx ?? par.hi ?? 100)) {
              warnAnalog('LIMIT limits', 'LIMIT MN is greater than MX.');
            }
            if (t === 'HYSTERESIS' && (par.lo ?? 20) >= (par.hi ?? 80)) {
              warnAnalog(
                'HYSTERESIS thresholds',
                'HYSTERESIS switch-off threshold (lo) should be below the switch-on threshold (hi).'
              );
            }
            if (t === 'FILTER' && (par.tauMs ?? 1000) < 0) {
              warnAnalog('FILTER time constant', 'FILTER tau must not be negative.');
            }
            if (t === 'AVG' && (par.samples ?? 10) < 1) {
              warnAnalog('AVG samples', 'AVG sample count N must be at least 1.');
            }
            if (t === 'TOTALIZER' && par.resetAddr && !parseBitAddress(par.resetAddr)) {
              warnAnalog(
                'TOTALIZER reset bit',
                `TOTALIZER reset "${par.resetAddr}" is not a bit address (e.g. I0.2).`
              );
            }
          }

          // Rule 7: No TRUE/FALSE constants on NO/NC contacts
          if ((t === 'NO' || t === 'NC') && (addr === 'TRUE' || addr === 'FALSE' || addr === '1' || addr === '0')) {
            addIssue({
              ruleCode: 'R7',
              severity: 'error',
              nodeId: node.id,
              title: 'Constant on NO/NC contact',
              message: `Contact ${t} uses constant "${addr}". Siemens LAD forbids TRUE/FALSE constants on NO/NC contacts.`,
              sourceRef: SRC_S7_1200,
            });
          }

          // Rule 8: P / N edge-detection instructions cannot be at left margin
          if (EDGE_RLO_TYPES.has(t) && currentAtRail) {
            addIssue({
              ruleCode: 'R8',
              severity: 'error',
              nodeId: node.id,
              title: 'Edge detection at left margin',
              message: `RLO edge instruction |${t}| cannot sit directly at the left power rail; add a preceding contact.`,
              sourceRef: `${SRC_USE_ELEMENTS}; ${SRC_PROHIBITED}`,
            });
          }

          // Rule 2 / Rule 5: Coils inside a box pin row
          if (opts.insidePinRow && isCoilType(t)) {
            addIssue({
              ruleCode: 'R5',
              severity: 'error',
              nodeId: node.id,
              title: 'Coil inside block pin row',
              message: `Coil ${t} cannot be placed inside a block input pin row.`,
              sourceRef: SRC_USE_ELEMENTS,
            });
          }

          // Rule 2: Plain output coil inside a parallel branch that does NOT start at the power rail
          if (opts.insideBranch && !opts.atRail && isCoilType(t) && !MID_ALLOWED_COILS.has(t)) {
            addIssue({
              ruleCode: 'R2',
              severity: 'error',
              nodeId: node.id,
              title: 'Coil branch must start at power rail',
              message: `Coil ${t} (${addr || '—'}) sits in a parallel branch that does not start directly at the power rail.`,
              sourceRef: `${SRC_BRANCHES}; ${SRC_S7_1200}`,
            });
          }

          // Rule 5: End-of-network classic coils (S, R, SP/SE/SD/SS/SF, SC/CU/CD) require preceding logic
          if (END_ONLY_CLASSIC_COILS.has(t) && currentAtRail && !opts.insidePinRow) {
            addIssue({
              ruleCode: 'R5',
              severity: 'error',
              nodeId: node.id,
              title: 'Missing preceding logic before coil',
              message: `${t} requires at least one preceding logic operation before it.`,
              sourceRef: SRC_S7_300,
            });
          }

          // Rule 5: SR/RS box must be the right-most instruction inside a parallel branch
          if (opts.insideBranch && (t === 'SR' || t === 'RS') && !isLastInSeries) {
            addIssue({
              ruleCode: 'R5',
              severity: 'error',
              nodeId: node.id,
              title: `${t} must be right-most in branch`,
              message: `${t} flip-flop box must be the right-most instruction inside its branch.`,
              sourceRef: SRC_S7_1200,
            });
          }

          // Rule 7 & Rule 2: Output coil must be at end of rung (no two coils in series or logic after coil)
          if (isCoilType(t) && !MID_ALLOWED_COILS.has(t) && !isLastInSeries && nextNode) {
            const nextIsAnotherCoil =
              nextNode.kind === 'ELEMENT' && isCoilType(nextNode.type);
            if (nextIsAnotherCoil) {
              addIssue({
                ruleCode: 'R7',
                severity: 'error',
                nodeId: node.id,
                title: 'Coil not at end of rung',
                message:
                  'Two output coils in series on one rung are not allowed; coil must be at the end of the rung or in parallel branches.',
                sourceRef: `${SRC_USE_ELEMENTS}; ${SRC_PROHIBITED}`,
              });
            } else if (PLAIN_COILS.has(t)) {
              addIssue({
                ruleCode: 'R2',
                severity: 'error',
                nodeId: node.id,
                title: 'Logic after plain output coil',
                message: `Plain coil (${addr || t}) belongs only at the right end; no contact or logic may follow it on the same rung.`,
                sourceRef: `${SRC_USE_ELEMENTS}; ${SRC_PROHIBITED}`,
              });
            } else if (END_ONLY_CLASSIC_COILS.has(t)) {
              addIssue({
                ruleCode: 'R5',
                severity: 'error',
                nodeId: node.id,
                title: 'End-of-network coil not at end',
                message: `${t} (${addr || '—'}) must be at the end of the network.`,
                sourceRef: SRC_S7_300,
              });
            }
          }

          // Inspect pin rows recursively
          for (const field of ALL_PIN_FIELDS) {
            const row = node[field];
            if (row && row.length > 0) {
              inspectSeries(row, {
                atRail: true,
                insideBranch: false,
                insidePinRow: true,
              });
            }
          }

          currentAtRail = false;
        } else {
          // BRANCH node
          const brAtRail = currentAtRail;
          const nonEmptyLegs = node.branches.filter((l) => l.length > 0);

          // Rule 4: Simultaneous branch cannot be inserted with empty main branch when parallel legs have elements
          if (node.branches[0]?.length === 0 && node.branches.slice(1).some((l) => l.length > 0)) {
            addIssue({
              ruleCode: 'R4',
              severity: 'error',
              nodeId: node.id,
              title: 'Main branch is empty',
              message: 'A simultaneous branch can only be inserted if the main branch already contains an element.',
              sourceRef: SRC_BRANCHES,
            });
          }

          // Rule 3: Unclosed branch with non-empty parallel legs leaves an open unconnected end
          // (Do NOT forbid empty branches!)
          if (node.closed === false && node.branches.slice(1).some((l) => l.length > 0)) {
            addIssue({
              ruleCode: 'R3',
              severity: 'error',
              nodeId: node.id,
              title: 'Unclosed branch (open end)',
              message: 'All elements and branches must be connected with no open ends; choose a closing point.',
              sourceRef: `${SRC_BRANCHES}; ${SRC_PROHIBITED}`,
            });
          }

          // Rule 5: A box branch must always start at the power rail
          if (!brAtRail && !opts.insidePinRow) {
            const hasBoxInAnyLeg = node.branches.some((leg) =>
              leg.some((ln) => ln.kind === 'ELEMENT' && isBlockType(ln.type))
            );
            if (hasBoxInAnyLeg) {
              addIssue({
                ruleCode: 'R5',
                severity: 'error',
                nodeId: node.id,
                title: 'Box branch not at power rail',
                message: 'A parallel branch containing a box must always start directly at the power rail.',
                sourceRef: `${SRC_BRANCHES}; ${SRC_S7_1200}`,
              });
            }
          }

          for (const leg of node.branches) {
            if (leg.length > 0) {
              inspectSeries(leg, {
                atRail: brAtRail,
                insideBranch: true,
                insidePinRow: opts.insidePinRow,
              });
            }
          }

          if (nonEmptyLegs.length > 0) {
            currentAtRail = false;
          }
        }
      }
    };

    inspectSeries(net.nodes, {
      atRail: true,
      insideBranch: false,
      insidePinRow: false,
    });

    // Rule 2: Max 16 output elements per network (S7-300/400)
    if (outputCount > 16) {
      addIssue({
        ruleCode: 'R2',
        severity: 'error',
        title: 'Too many outputs in network',
        message: `Network has ${outputCount} output elements; S7-300/400 allows max 16 output elements per network.`,
        sourceRef: SRC_S7_300,
      });
    }

    // Rule 6: Only one jump and one jump label per network
    if (jumpCount > 1) {
      addIssue({
        ruleCode: 'R6',
        severity: 'error',
        title: 'Multiple jump instructions',
        message: `Network contains ${jumpCount} jump instructions (JMP/JMPN); only one is allowed per network.`,
        sourceRef: `${SRC_USE_ELEMENTS}; ${SRC_S7_300}`,
      });
    }
    if (labelCount > 1) {
      addIssue({
        ruleCode: 'R6',
        severity: 'error',
        title: 'Multiple jump labels',
        message: `Network contains ${labelCount} jump labels (LBL); only one is allowed per network.`,
        sourceRef: `${SRC_USE_ELEMENTS}; ${SRC_S7_300}`,
      });
    }
  });

  // Duplicate coil address -> info note ONLY ("last write wins in scan order")
  for (const [addr, occurrences] of coilWritesByAddr.entries()) {
    if (occurrences.length >= 2) {
      for (const occ of occurrences) {
        seq += 1;
        violations.push({
          id: `info_dup_${addr}_${seq}`,
          networkId: occ.networkId,
          networkIndex: occ.networkIndex,
          networkTitle: occ.networkTitle,
          nodeId: occ.nodeId,
          ruleCode: 'I_DUP_COIL',
          severity: 'info',
          title: `Duplicate coil ${addr}`,
          message: 'last write wins in scan order',
          sourceRef: 'Scan cycle note (allowed in Siemens LAD)',
        });
      }
    }
  }

  const byNetwork: Record<string, RuleViolation[]> = {};
  const errorCountByNetwork: Record<string, number> = {};
  const warningCountByNetwork: Record<string, number> = {};
  const infoCountByNetwork: Record<string, number> = {};

  for (const net of networks) {
    byNetwork[net.id] = [];
    errorCountByNetwork[net.id] = 0;
    warningCountByNetwork[net.id] = 0;
    infoCountByNetwork[net.id] = 0;
  }

  let totalErrors = 0;
  let totalWarnings = 0;
  let totalInfos = 0;

  for (const v of violations) {
    if (!byNetwork[v.networkId]) byNetwork[v.networkId] = [];
    byNetwork[v.networkId].push(v);
    if (v.severity === 'error') {
      errorCountByNetwork[v.networkId] = (errorCountByNetwork[v.networkId] || 0) + 1;
      totalErrors += 1;
    } else if (v.severity === 'warning') {
      warningCountByNetwork[v.networkId] = (warningCountByNetwork[v.networkId] || 0) + 1;
      totalWarnings += 1;
    } else {
      infoCountByNetwork[v.networkId] = (infoCountByNetwork[v.networkId] || 0) + 1;
      totalInfos += 1;
    }
  }

  return {
    violations,
    byNetwork,
    errorCountByNetwork,
    warningCountByNetwork,
    infoCountByNetwork,
    totalErrors,
    totalWarnings,
    totalInfos,
  };
}

/** Counts outputs, jumps, and labels anywhere inside a network */
function countNetworkStats(nodes: LadderNode[]): {
  outputs: number;
  jumps: number;
  labels: number;
} {
  let outputs = 0;
  let jumps = 0;
  let labels = 0;
  const walk = (list: LadderNode[]) => {
    for (const node of list) {
      if (node.kind === 'ELEMENT') {
        if (isOutputElementType(node.type)) outputs += 1;
        if (JUMP_TYPES.has(node.type)) jumps += 1;
        if (node.type === 'LBL') labels += 1;
        for (const f of ALL_PIN_FIELDS) {
          const row = node[f];
          if (row) walk(row);
        }
      } else {
        node.branches.forEach(walk);
      }
    }
  };
  walk(nodes);
  return { outputs, jumps, labels };
}

/** Finds where a nodeId lives and whether its list starts directly at the power rail */
function locateInsertionList(
  nodes: LadderNode[],
  targetNodeId: string,
  atRail = true,
  insideBranch = false,
  insidePinRow = false
): {
  list: LadderNode[];
  index: number;
  atRail: boolean;
  insideBranch: boolean;
  insidePinRow: boolean;
} | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.id === targetNodeId) {
      return { list: nodes, index: i, atRail, insideBranch, insidePinRow };
    }
    if (n.kind === 'BRANCH') {
      for (const leg of n.branches) {
        const res = locateInsertionList(leg, targetNodeId, atRail && i === 0, true, insidePinRow);
        if (res) return res;
      }
    } else {
      for (const f of ALL_PIN_FIELDS) {
        const row = n[f];
        if (row) {
          const res = locateInsertionList(row, targetNodeId, true, false, true);
          if (res) return res;
        }
      }
    }
  }
  return null;
}

/** Checks whether a branch starts at the left power rail in its parent list */
function doesBranchStartAtRail(nodes: LadderNode[], branchId: string, parentAtRail = true): boolean {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.kind === 'BRANCH') {
      if (n.id === branchId) return parentAtRail && i === 0;
      for (const leg of n.branches) {
        if (findBranchById([{ id: '_', title: '', comment: '', nodes: leg }], '_', branchId)) {
          return doesBranchStartAtRail(leg, branchId, parentAtRail && i === 0);
        }
      }
    } else {
      for (const f of ALL_PIN_FIELDS) {
        const row = n[f];
        if (row && findBranchById([{ id: '_', title: '', comment: '', nodes: row }], '_', branchId)) {
          return doesBranchStartAtRail(row, branchId, true);
        }
      }
    }
  }
  return false;
}

export interface PlacementGuardResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Prevents invalid placements in the editor before mutating the ladder AST,
 * naming the exact Siemens rule that blocks the action.
 */
export function checkF8BranchAllowed(
  networks: Network[],
  selection: SelectionTarget
): PlacementGuardResult {
  const net = networks.find((n) => n.id === selection.networkId);
  if (!net) return { allowed: false, reason: 'No active network selected.' };

  // Opening another parallel leg on an existing branch is allowed
  if (selection.branchId !== undefined && selection.legIndex !== undefined && !selection.nodeId) {
    return { allowed: true };
  }

  // Rule 4: a simultaneous branch can only be inserted if the main branch already contains an element
  if (selection.pinOwnerId && selection.pinName && (!selection.nodeId || selection.nodeId === selection.pinOwnerId)) {
    const owner = net.nodes.length > 0 ? locateInsertionList(net.nodes, selection.pinOwnerId) : null;
    if (owner) {
      const el = owner.list[owner.index];
      if (el?.kind === 'ELEMENT') {
        const field = getBoxPinField(el.type, selection.pinName);
        if ((el[field] ?? []).length === 0) {
          return {
            allowed: false,
            reason: 'Rule 4: Add at least one element to the pin main branch before opening an F8 branch.',
          };
        }
      }
    }
    return { allowed: true };
  }

  if (!selection.nodeId && net.nodes.length === 0) {
    return {
      allowed: false,
      reason: 'Rule 4: Add an element to the main branch before inserting an F8 simultaneous branch.',
    };
  }

  return { allowed: true };
}

export function checkElementInsertAllowed(
  networks: Network[],
  selection: SelectionTarget,
  type: ElementType
): PlacementGuardResult {
  const net = networks.find((n) => n.id === selection.networkId);
  if (!net) return { allowed: false, reason: 'No active network selected.' };

  const stats = countNetworkStats(net.nodes);

  // Rule 2: Max 16 output elements per network
  if (isOutputElementType(type) && stats.outputs >= 16) {
    return {
      allowed: false,
      reason: 'Rule 2: S7-300/400 allows max 16 output elements per network.',
    };
  }

  // Rule 6: Only one jump and one label per network
  if (JUMP_TYPES.has(type) && stats.jumps >= 1) {
    return {
      allowed: false,
      reason: 'Rule 6: Only one jump instruction (JMP/JMPN) is allowed per network.',
    };
  }
  if (type === 'LBL' && stats.labels >= 1) {
    return {
      allowed: false,
      reason: 'Rule 6: Only one jump label (LBL) is allowed per network.',
    };
  }

  const pinCtx = selection.nodeId
    ? findPinContext(networks, selection.networkId, selection.nodeId)
    : null;
  const inPinRow = Boolean(
    (selection.pinOwnerId && selection.pinName) || pinCtx
  );

  // Inside a box pin row: no output coils
  if (inPinRow && isCoilType(type)) {
    return {
      allowed: false,
      reason: 'Rule 2/5: Output coils cannot be placed inside a block input pin row.',
    };
  }

  // Inserting into an empty branch leg
  if (selection.branchId && selection.legIndex !== undefined && !selection.nodeId) {
    const br = findBranchById(networks, selection.networkId, selection.branchId);
    const leg = br?.branches[selection.legIndex] ?? [];
    const brAtRail = doesBranchStartAtRail(net.nodes, selection.branchId, true);
    const isLegStart = leg.length === 0;

    if (EDGE_RLO_TYPES.has(type) && isLegStart) {
      return {
        allowed: false,
        reason: `Rule 8: |${type}| edge detection cannot be at the left margin of a branch; insert a contact first.`,
      };
    }

    if (END_ONLY_CLASSIC_COILS.has(type) && isLegStart && !inPinRow) {
      return {
        allowed: false,
        reason: `Rule 5: ${type} requires a preceding logic operation before it.`,
      };
    }

    if (isCoilType(type) && !MID_ALLOWED_COILS.has(type) && !brAtRail) {
      return {
        allowed: false,
        reason: 'Rule 2: A coil in a parallel branch is only allowed when that branch starts at the power rail.',
      };
    }

    if (!inPinRow && isBlockType(type) && !brAtRail) {
      return {
        allowed: false,
        reason: 'Rule 5: A parallel branch containing a box must always start directly at the power rail.',
      };
    }

    if (leg.length > 0) {
      const last = leg[leg.length - 1];
      if (last.kind === 'ELEMENT') {
        if ((last.type === 'SR' || last.type === 'RS')) {
          return {
            allowed: false,
            reason: `Rule 5: ${last.type} box must be the right-most instruction in a branch.`,
          };
        }
        if ((PLAIN_COILS.has(last.type) || END_ONLY_CLASSIC_COILS.has(last.type)) && !isCoilType(type)) {
          return {
            allowed: false,
            reason: 'Rule 2: No contact or logic may follow a coil on the same rung.',
          };
        }
      }
    }
    return { allowed: true };
  }

  // Direct insertion into a multi-pin box pin row
  if (
    selection.pinOwnerId &&
    selection.pinName &&
    (!selection.nodeId || selection.nodeId === selection.pinOwnerId)
  ) {
    const ownerLoc = locateInsertionList(net.nodes, selection.pinOwnerId);
    const owner = ownerLoc?.list[ownerLoc.index];
    const row =
      owner?.kind === 'ELEMENT'
        ? owner[getBoxPinField(owner.type, selection.pinName)] ?? []
        : [];
    if (EDGE_RLO_TYPES.has(type) && row.length === 0) {
      return {
        allowed: false,
        reason: `Rule 8: |${type}| edge detection cannot be at the left margin; insert a contact first.`,
      };
    }
    return { allowed: true };
  }

  // Insertion onto main rung or after a selected element
  if (!selection.nodeId) {
    // Appending at end of main network nodes
    const isStart = net.nodes.length === 0;
    if (EDGE_RLO_TYPES.has(type) && isStart) {
      return {
        allowed: false,
        reason: `Rule 8: |${type}| edge detection cannot be at the left margin; insert a contact first.`,
      };
    }
    if (END_ONLY_CLASSIC_COILS.has(type) && isStart) {
      return {
        allowed: false,
        reason: `Rule 5: ${type} requires a preceding logic operation before it.`,
      };
    }
    if (net.nodes.length > 0) {
      const last = net.nodes[net.nodes.length - 1];
      if (
        last.kind === 'ELEMENT' &&
        (PLAIN_COILS.has(last.type) || END_ONLY_CLASSIC_COILS.has(last.type)) &&
        !isCoilType(type)
      ) {
        return {
          allowed: false,
          reason: 'Rule 2: No contact or logic may follow an output coil on the same rung.',
        };
      }
    }
    return { allowed: true };
  }

  const loc = locateInsertionList(net.nodes, selection.nodeId);
  if (loc) {
    const selected = loc.list[loc.index];
    if (selected?.kind === 'ELEMENT') {
      if (loc.insideBranch && (selected.type === 'SR' || selected.type === 'RS')) {
        return {
          allowed: false,
          reason: `Rule 5: ${selected.type} box must be the right-most instruction in a branch.`,
        };
      }
      if (
        (PLAIN_COILS.has(selected.type) || END_ONLY_CLASSIC_COILS.has(selected.type)) &&
        !isCoilType(type)
      ) {
        return {
          allowed: false,
          reason: 'Rule 2: Plain output coil belongs at the right end; no contact or logic may follow a coil.',
        };
      }
    }
    if (loc.insideBranch) {
      const brAtRail = loc.atRail;
      if (isCoilType(type) && !MID_ALLOWED_COILS.has(type) && !brAtRail) {
        return {
          allowed: false,
          reason: 'Rule 2: A coil in a parallel branch is only allowed when that branch starts at the power rail.',
        };
      }
      if (!loc.insidePinRow && isBlockType(type) && !brAtRail) {
        return {
          allowed: false,
          reason: 'Rule 5: A parallel branch containing a box must start directly at the power rail.',
        };
      }
    }
  }

  return { allowed: true };
}

export function checkElementUpdateAllowed(
  el: ElementNode,
  patch: Partial<ElementNode>
): PlacementGuardResult {
  const nextType = patch.type ?? el.type;
  const nextAddr = normalizeAddress(patch.address ?? el.address);
  if (
    (nextType === 'NO' || nextType === 'NC') &&
    (nextAddr === 'TRUE' || nextAddr === 'FALSE' || nextAddr === '1' || nextAddr === '0')
  ) {
    return {
      allowed: false,
      reason: 'Rule 7: TRUE/FALSE constants are not allowed on NO/NC contacts.',
    };
  }
  return { allowed: true };
}
