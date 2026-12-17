import { ElementNode, LadderNode, Network } from '../types/plc';
import {
  CMP_OPS,
  IEC_TIMER_TYPES,
  S5_TIMER_BOX_TYPES,
  getAnalogParams,
  getTimerTV,
} from './plcEngine';

/** Compact "key=value" comment of the analog params that matter for STL. */
function analogParamComment(el: ElementNode): string {
  const par = getAnalogParams(el);
  const parts: string[] = [];
  const num = (label: string, v?: number) => {
    if (v !== undefined) parts.push(`${label}=${v}`);
  };
  switch (el.type) {
    case 'SCALE':
    case 'UNSCALE':
      num('LO_LIM', par.lo);
      num('HI_LIM', par.hi);
      parts.push(`BIPOLAR=${par.bipolar ? 'TRUE' : 'FALSE'}`);
      break;
    case 'LIMIT':
      num('MN', par.mn ?? par.lo);
      num('MX', par.mx ?? par.hi);
      break;
    case 'FILTER':
      num('TAU_MS', par.tauMs);
      break;
    case 'RAMP':
      num('RATE_UP/S', par.rateUp);
      num('RATE_DOWN/S', par.rateDown);
      break;
    case 'HYSTERESIS':
      num('ON>=', par.hi);
      num('OFF<=', par.lo);
      break;
    case 'PID':
      num('GAIN', par.kp);
      num('TI_MS', par.tiMs);
      num('TD_MS', par.tdMs);
      num('OUT_LO', par.lo);
      num('OUT_HI', par.hi);
      if (par.manual) num('MAN', par.manualValue);
      break;
    case 'AVG':
      num('N', par.samples);
      break;
    case 'TOTALIZER':
      parts.push(`UNIT=per ${par.unit ?? 'h'}`);
      if (par.resetAddr) parts.push(`RESET=${par.resetAddr}`);
      break;
    default:
      break;
  }
  return parts.join(' ');
}

const TIMER_STL_OPCODE: Record<string, string> = {
  S_PULSE: 'SP',
  TP: 'SP',
  SP_COIL: 'SP',
  S_PEXT: 'SE',
  SE_COIL: 'SE',
  S_ODT: 'SD',
  TON: 'SD',
  SD_COIL: 'SD',
  S_ODTS: 'SS',
  SS_COIL: 'SS',
  S_OFFDT: 'SF',
  TOF: 'SF',
  SF_COIL: 'SF',
};

function formatElementOp(el: ElementNode, isOrFirst: boolean): string[] {
  const addr = el.address || '???';
  const tv = getTimerTV(el);

  switch (el.type) {
    case 'NO':
      return [`${isOrFirst ? 'O' : 'A'}     ${addr}`];
    case 'NC':
      return [`${isOrFirst ? 'ON' : 'AN'}    ${addr}`];
    case 'NOT':
      return ['NOT'];
    case 'P':
      return [`FP    ${el.edgeBit || 'M1.0'}`];
    case 'N':
      return [`FN    ${el.edgeBit || 'M1.0'}`];
    case 'POS_BOX':
      return [`A     ${addr}`, `FP    ${el.edgeBit || 'M1.0'}`];
    case 'NEG_BOX':
      return [`A     ${addr}`, `FN    ${el.edgeBit || 'M1.0'}`];
    case 'MID':
      return [`=     ${addr}`];
    case 'COIL':
      return [`=     ${addr}`];
    case 'NCOIL':
      return ['NOT', `=     ${addr}`];
    case 'SET':
      return [`S     ${addr}`];
    case 'RESET':
      return [`R     ${addr}`];
    case 'POS_COIL':
      return [`FP    ${el.edgeBit || 'M1.0'}`, `=     ${addr}`];
    case 'NEG_COIL':
      return [`FN    ${el.edgeBit || 'M1.0'}`, `=     ${addr}`];
    case 'SAVE':
      return ['SAVE'];
    case 'SR': {
      const lines: string[] = [];
      if (el.pinSRow !== undefined) {
        if (el.pinSRow.length > 0) {
          lines.push(...emitPinRowSTL(el.pinSRow));
          lines.push(`S     ${addr}`);
        }
      } else {
        lines.push(`S     ${addr}`);
      }
      if (el.pinRRow !== undefined) {
        if (el.pinRRow.length > 0) {
          lines.push(...emitPinRowSTL(el.pinRRow));
          lines.push(`R     ${addr}`);
        }
      } else if (el.pin2?.address) {
        lines.push(`${el.pin2.contactType === 'NC' ? 'AN' : 'A'}     ${el.pin2.address}`);
        lines.push(`R     ${addr}`);
      }
      lines.push(`A     ${addr}`);
      return lines;
    }
    case 'RS': {
      const lines: string[] = [];
      if (el.pinRRow !== undefined) {
        if (el.pinRRow.length > 0) {
          lines.push(...emitPinRowSTL(el.pinRRow));
          lines.push(`R     ${addr}`);
        }
      } else {
        lines.push(`R     ${addr}`);
      }
      if (el.pinSRow !== undefined) {
        if (el.pinSRow.length > 0) {
          lines.push(...emitPinRowSTL(el.pinSRow));
          lines.push(`S     ${addr}`);
        }
      } else if (el.pin2?.address) {
        lines.push(`${el.pin2.contactType === 'NC' ? 'AN' : 'A'}     ${el.pin2.address}`);
        lines.push(`S     ${addr}`);
      }
      lines.push(`A     ${addr}`);
      return lines;
    }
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
      const op = TIMER_STL_OPCODE[el.type] || 'SD';
      const lines: string[] = [];
      const isS5Box = S5_TIMER_BOX_TYPES.includes(el.type);
      const isIECBox = IEC_TIMER_TYPES.includes(el.type);
      const primaryRow = isS5Box ? el.pinSRow : isIECBox ? el.pinInRow : undefined;
      if (primaryRow && primaryRow.length > 0) {
        lines.push(...emitPinRowSTL(primaryRow));
      }
      lines.push(`L     ${tv}`, `${op}    ${addr}`);
      if (el.pinRRow !== undefined) {
        if (el.pinRRow.length > 0) {
          lines.push(...emitPinRowSTL(el.pinRRow));
          lines.push(`R     ${addr}`);
        }
      } else if (el.pin2?.address) {
        lines.push(`${el.pin2.contactType === 'NC' ? 'AN' : 'A'}     ${el.pin2.address}`);
        lines.push(`R     ${addr}`);
      }
      lines.push(`A     ${addr}`);
      return lines;
    }
    case 'S_CU':
    case 'CU_COIL':
    case 'CTU': {
      const lines: string[] = [];
      if (el.pinInRow && el.pinInRow.length > 0) {
        lines.push(...emitPinRowSTL(el.pinInRow));
      }
      lines.push(`CU    ${addr}`);
      if (el.pinSRow !== undefined) {
        if (el.pinSRow.length > 0) {
          lines.push(...emitPinRowSTL(el.pinSRow));
          lines.push(`L     C#${el.presetValue ?? 5}`);
          lines.push(`S     ${addr}`);
        }
      } else if (el.pinS?.address) {
        lines.push(`${el.pinS.contactType === 'NC' ? 'AN' : 'A'}     ${el.pinS.address}`);
        lines.push(`L     C#${el.presetValue ?? 5}`);
        lines.push(`S     ${addr}`);
      }
      if (el.pinRRow !== undefined) {
        if (el.pinRRow.length > 0) {
          lines.push(...emitPinRowSTL(el.pinRRow));
          lines.push(`R     ${addr}`);
        }
      } else if (el.pin2?.address) {
        lines.push(`${el.pin2.contactType === 'NC' ? 'AN' : 'A'}     ${el.pin2.address}`);
        lines.push(`R     ${addr}`);
      }
      if (el.type === 'CTU') {
        lines.push(`L     ${addr}`);
        lines.push(`L     ${el.presetValue ?? 5}`);
        lines.push('>=I');
      } else {
        lines.push(`A     ${addr}`);
      }
      return lines;
    }
    case 'S_CD':
    case 'CD_COIL':
    case 'CTD': {
      const lines: string[] = [];
      if (el.pinCDRow && el.pinCDRow.length > 0) {
        lines.push(...emitPinRowSTL(el.pinCDRow));
      }
      lines.push(`CD    ${addr}`);
      if (el.pinSRow !== undefined) {
        if (el.pinSRow.length > 0) {
          lines.push(...emitPinRowSTL(el.pinSRow));
          lines.push(`L     C#${el.presetValue ?? 5}`);
          lines.push(`S     ${addr}`);
        }
      } else if (el.pinS?.address) {
        lines.push(`${el.pinS.contactType === 'NC' ? 'AN' : 'A'}     ${el.pinS.address}`);
        lines.push(`L     C#${el.presetValue ?? 5}`);
        lines.push(`S     ${addr}`);
      }
      if (el.pinRRow !== undefined) {
        if (el.pinRRow.length > 0) {
          lines.push(...emitPinRowSTL(el.pinRRow));
          if (el.type === 'CTD') {
            lines.push(`L     C#${el.presetValue ?? 5}`);
            lines.push(`S     ${addr}`);
          } else {
            lines.push(`R     ${addr}`);
          }
        }
      } else if (el.pin2?.address) {
        lines.push(`${el.pin2.contactType === 'NC' ? 'AN' : 'A'}     ${el.pin2.address}`);
        if (el.type === 'CTD') {
          lines.push(`L     C#${el.presetValue ?? 5}`);
          lines.push(`S     ${addr}`);
        } else {
          lines.push(`R     ${addr}`);
        }
      }
      if (el.type === 'CTD') {
        lines.push(`L     ${addr}`);
        lines.push('L     0');
        lines.push('==I');
      } else {
        lines.push(`A     ${addr}`);
      }
      return lines;
    }
    case 'S_CUD': {
      const lines: string[] = [];
      if (el.pinInRow && el.pinInRow.length > 0) {
        lines.push(...emitPinRowSTL(el.pinInRow));
      }
      lines.push(`CU    ${addr}`);
      if (el.pinCDRow !== undefined) {
        if (el.pinCDRow.length > 0) {
          lines.push(...emitPinRowSTL(el.pinCDRow));
          lines.push(`CD    ${addr}`);
        }
      } else if (el.pinCD?.address) {
        lines.push(`${el.pinCD.contactType === 'NC' ? 'AN' : 'A'}     ${el.pinCD.address}`);
        lines.push(`CD    ${addr}`);
      }
      if (el.pinSRow !== undefined) {
        if (el.pinSRow.length > 0) {
          lines.push(...emitPinRowSTL(el.pinSRow));
          lines.push(`L     C#${el.presetValue ?? 5}`);
          lines.push(`S     ${addr}`);
        }
      } else if (el.pinS?.address) {
        lines.push(`${el.pinS.contactType === 'NC' ? 'AN' : 'A'}     ${el.pinS.address}`);
        lines.push(`L     C#${el.presetValue ?? 5}`);
        lines.push(`S     ${addr}`);
      }
      if (el.pinRRow !== undefined) {
        if (el.pinRRow.length > 0) {
          lines.push(...emitPinRowSTL(el.pinRRow));
          lines.push(`R     ${addr}`);
        }
      } else if (el.pin2?.address) {
        lines.push(`${el.pin2.contactType === 'NC' ? 'AN' : 'A'}     ${el.pin2.address}`);
        lines.push(`R     ${addr}`);
      }
      lines.push(`A     ${addr}`);
      return lines;
    }
    case 'SC_COIL':
      return [`L     C#${el.presetValue ?? 5}`, `S     ${addr}`];
    case 'CMP_EQ':
    case 'CMP_NE':
    case 'CMP_GT':
    case 'CMP_LT':
    case 'CMP_GE':
    case 'CMP_LE': {
      const op = CMP_OPS[el.type] || '==';
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '0'}`, `${op}I`];
    }
    case 'INV_I':
      return [`L     ${el.in1 || 'MW0'}`, 'INVI', `T     ${el.out || 'MW2'}`];
    case 'NEG_I':
      return [`L     ${el.in1 || 'MW0'}`, 'NEGI', `T     ${el.out || 'MW2'}`];
    case 'BCD_I':
      return [`L     ${el.in1 || 'MW0'}`, 'BTI', `T     ${el.out || 'MW2'}`];
    case 'I_BCD':
      return [`L     ${el.in1 || 'MW0'}`, 'ITB', `T     ${el.out || 'MW2'}`];
    case 'ADD_I':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, '+I', `T     ${el.out || 'MW2'}`];
    case 'SUB_I':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, '-I', `T     ${el.out || 'MW2'}`];
    case 'MUL_I':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, '*I', `T     ${el.out || 'MW2'}`];
    case 'DIV_I':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, '/I', `T     ${el.out || 'MW2'}`];
    case 'ADD_R':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, '+R', `T     ${el.out || 'MW2'}`];
    case 'SUB_R':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, '-R', `T     ${el.out || 'MW2'}`];
    case 'MUL_R':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, '*R', `T     ${el.out || 'MW2'}`];
    case 'DIV_R':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, '/R', `T     ${el.out || 'MW2'}`];
    case 'MOVE':
      return [`L     ${el.in1 || 'MW0'}`, `T     ${el.out || 'MW2'}`];
    case 'WAND_W':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, 'AW', `T     ${el.out || 'MW2'}`];
    case 'WOR_W':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, 'OW', `T     ${el.out || 'MW2'}`];
    case 'WXOR_W':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, 'XOW', `T     ${el.out || 'MW2'}`];
    case 'SHL_W':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, 'SLW', `T     ${el.out || 'MW2'}`];
    case 'SHR_W':
      return [`L     ${el.in1 || 'MW0'}`, `L     ${el.in2 || '1'}`, 'SRW', `T     ${el.out || 'MW2'}`];
    case 'SCALE': {
      const par = getAnalogParams(el);
      return [
        `// SCALE (FC105) ${analogParamComment(el)} RET_VAL error bit: ${addr}`,
        'CALL  FC 105',
        `      IN     := ${el.in1 || 'PIW0'}`,
        `      LO_LIM := ${(par.lo ?? 0).toFixed(1)}`,
        `      HI_LIM := ${(par.hi ?? 100).toFixed(1)}`,
        `      BIPOLAR:= ${par.bipolar ? 'TRUE' : 'FALSE'}`,
        `      OUT    := ${el.out || 'MW20'}`,
      ];
    }
    case 'UNSCALE': {
      const par = getAnalogParams(el);
      return [
        `// UNSCALE (FC106) ${analogParamComment(el)} RET_VAL error bit: ${addr}`,
        'CALL  FC 106',
        `      IN     := ${el.in1 || 'MW20'}`,
        `      LO_LIM := ${(par.lo ?? 0).toFixed(1)}`,
        `      HI_LIM := ${(par.hi ?? 100).toFixed(1)}`,
        `      BIPOLAR:= ${par.bipolar ? 'TRUE' : 'FALSE'}`,
        `      OUT    := ${el.out || 'PQW0'}`,
      ];
    }
    case 'LIMIT':
      return [
        `// LIMIT ${analogParamComment(el)}`,
        `L     ${el.in1 || 'MW20'}`,
        `T     ${el.out || 'MW22'} // clamped to MN..MX in the simulator FB`,
      ];
    case 'FILTER':
      return [
        `// FILTER (PT1 lag) ${analogParamComment(el)}`,
        `L     ${el.in1 || 'MW20'}`,
        `T     ${el.out || 'MW24'} // first-order lag state kept in instance data`,
      ];
    case 'RAMP':
      return [
        `// RAMP ${analogParamComment(el)}`,
        `L     ${el.in1 || 'MW24'}`,
        `T     ${el.out || 'MW26'} // rate-limited toward IN`,
      ];
    case 'HYSTERESIS':
      return [
        `// HYSTERESIS ${analogParamComment(el)} Q=${addr}`,
        `L     ${el.in1 || 'MW20'}`,
        `A     ${addr}`,
      ];
    case 'PID':
      return [
        `// PID (CONT_C style) ${analogParamComment(el)}`,
        'CALL  FB 41, DB 41 // CONT_C (instance DB to be created in the project)',
        `      SP_INT := ${el.in1 || '50'}`,
        `      PV_IN  := ${el.in2 || 'MW20'}`,
        `      LMN    := ${el.out || 'MW28'}`,
      ];
    case 'AVG':
      return [
        `// AVG (moving average) ${analogParamComment(el)}`,
        `L     ${el.in1 || 'MW20'}`,
        `T     ${el.out || 'MW30'} // ring-buffer average in instance data`,
      ];
    case 'TOTALIZER':
      return [
        `// TOTALIZER ${analogParamComment(el)}`,
        `L     ${el.in1 || 'MW20'}`,
        `T     ${el.out || 'MW32'} // accumulated total in instance data`,
      ];
    case 'JMP':
      return [`JC    ${addr}`];
    case 'JMPN':
      return [`JCN   ${addr}`];
    case 'LBL':
      return [`${addr}: NOP 0`];
  }
}

function emitPinRowSTL(nodes: LadderNode[]): string[] {
  if (nodes.length === 0) return [];
  if (nodes.length === 1 && nodes[0].kind === 'BRANCH') {
    if (nodes[0].closed === false) {
      const mainLeg = nodes[0].branches[0] ?? [];
      return mainLeg.length > 0 ? emitPinRowSTL(mainLeg) : [];
    }
    const nonEmptyLegs = nodes[0].branches.filter((leg) => leg.length > 0);
    if (nonEmptyLegs.length === 0) return [];
    const lines: string[] = [];
    nonEmptyLegs.forEach((leg, idx) => {
      const isFirst = idx === 0;
      const isSingleContact =
        leg.length === 1 &&
        leg[0].kind === 'ELEMENT' &&
        (leg[0].type === 'NO' || leg[0].type === 'NC');
      if (isSingleContact) {
        lines.push(...formatElementOp(leg[0] as ElementNode, !isFirst));
      } else {
        lines.push(isFirst ? 'A(' : 'O(');
        lines.push(...emitSeries(leg, '  '));
        lines.push(')');
      }
    });
    return lines;
  }
  return emitSeries(nodes, '');
}

function emitSeries(nodes: LadderNode[], indent = ''): string[] {
  const lines: string[] = [];
  for (const node of nodes) {
    if (node.kind === 'ELEMENT') {
      const opLines = formatElementOp(node, false);
      for (const l of opLines) {
        if (node.type === 'LBL') {
          lines.push(l);
        } else {
          lines.push(`${indent}${l}`);
        }
      }
    } else {
      if (node.closed === false) {
        // An unclosed parallel branch is not joined back into the rung/pin row
        const mainLeg = node.branches[0] ?? [];
        if (mainLeg.length > 0) {
          lines.push(...emitSeries(mainLeg, indent));
        }
        continue;
      }
      const nonEmptyLegs = node.branches.filter((leg) => leg.length > 0);
      if (nonEmptyLegs.length === 0) continue;
      if (nonEmptyLegs.length === 1) {
        lines.push(...emitSeries(nonEmptyLegs[0], indent));
        continue;
      }

      const allSimpleSingleContacts = nonEmptyLegs.every(
        (leg) =>
          leg.length === 1 &&
          leg[0].kind === 'ELEMENT' &&
          (leg[0].type === 'NO' || leg[0].type === 'NC')
      );

      lines.push(`${indent}A(`);
      if (allSimpleSingleContacts) {
        nonEmptyLegs.forEach((leg) => {
          const el = leg[0] as ElementNode;
          const opLines = formatElementOp(el, true);
          for (const l of opLines) lines.push(`${indent}  ${l}`);
        });
      } else {
        nonEmptyLegs.forEach((leg) => {
          if (
            leg.length === 1 &&
            leg[0].kind === 'ELEMENT' &&
            (leg[0].type === 'NO' || leg[0].type === 'NC')
          ) {
            const opLines = formatElementOp(leg[0], true);
            for (const l of opLines) lines.push(`${indent}  ${l}`);
          } else {
            lines.push(`${indent}  O(`);
            lines.push(...emitSeries(leg, `${indent}    `));
            lines.push(`${indent}  )`);
          }
        });
      }
      lines.push(`${indent})`);
    }
  }
  return lines;
}

export function generateNetworkSTL(net: Network, index: number): string {
  const header = [
    `NETWORK ${index + 1}`,
    `TITLE = ${net.title || `Network ${index + 1}`}`,
  ];
  if (net.comment.trim()) {
    header.push(`// ${net.comment.trim()}`);
  }
  if (net.nodes.length === 0) {
    header.push('      NOP   0');
  } else {
    const body = emitSeries(net.nodes, '      ');
    header.push(...body);
  }
  return header.join('\n');
}

export function generateProgramSTL(networks: Network[]): string {
  if (networks.length === 0) {
    return '// Empty OB1 Program\nNETWORK 1\n      NOP   0';
  }
  return networks.map((net, i) => generateNetworkSTL(net, i)).join('\n\n');
}
