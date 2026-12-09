import { PresetProgram } from '../types/plc';

export const DEFAULT_SYMBOLS: Record<string, string> = {
  'I0.0': 'START_PB',
  'I0.1': 'STOP_PB',
  'I0.2': 'PUMP_SET',
  'I0.3': 'PUMP_RST',
  'I0.4': 'AUTO_MODE',
  'I0.5': 'MAN_OVR',
  'I0.6': 'GUARD_OK',
  'I0.7': 'ESTOP_NC',
  'Q0.0': 'MOTOR_RUN',
  'Q0.1': 'PUMP_VALVE',
  'Q0.2': 'ALARM_LAMP',
  'Q0.3': 'CONVEYOR',
  'M0.0': 'PUMP_MEM',
  'M0.1': 'FAULT_LAT',
  'T1': 'START_DLY',
  'C1': 'PART_CNT',
};

export const PRESET_PROGRAMS: PresetProgram[] = [
  {
    id: 'default-suite',
    name: 'S7 Starter Suite (NW1–NW4: Latch + SR + F8 + AND)',
    summary: 'Motor seal-in latch, SR flip-flop pump, nested F8 branch with TON, and NW4 I0.1 AND I0.2 driving Q0.1.',
    symbols: { ...DEFAULT_SYMBOLS },
    networks: [
      {
        id: 'net_1',
        title: 'Motor Start / Stop Seal-In Latch',
        comment: 'Toggle I0.0 to energize Q0.0. Q0.0 seals in until I0.1 (NC) opens.',
        nodes: [
          {
            id: 'br_1',
            kind: 'BRANCH',
            branches: [
              [{ id: 'el_1', kind: 'ELEMENT', type: 'NO', address: 'I0.0' }],
              [{ id: 'el_2', kind: 'ELEMENT', type: 'NO', address: 'Q0.0' }],
            ],
          },
          { id: 'el_3', kind: 'ELEMENT', type: 'NC', address: 'I0.1' },
          { id: 'el_4', kind: 'ELEMENT', type: 'COIL', address: 'Q0.0' },
        ],
      },
      {
        id: 'net_2',
        title: 'SR Flip-Flop Pump Control (Reset Dominant)',
        comment: 'I0.2 sets M0.0; I0.3 resets M0.0 with R1 priority, driving Q0.1.',
        nodes: [
          {
            id: 'el_6',
            kind: 'ELEMENT',
            type: 'SR',
            address: 'M0.0',
            pinSRow: [{ id: 'el_5', kind: 'ELEMENT', type: 'NO', address: 'I0.2' }],
            pinRRow: [{ id: 'el_6_r1', kind: 'ELEMENT', type: 'NO', address: 'I0.3' }],
          },
          { id: 'el_7', kind: 'ELEMENT', type: 'COIL', address: 'Q0.1' },
        ],
      },
      {
        id: 'net_3',
        title: 'F8 Branch-from-a-Branch + TON Delay',
        comment: 'Nested parallel OR inside branch feeding a 2s TON timer to Q0.2.',
        nodes: [
          {
            id: 'el_12',
            kind: 'ELEMENT',
            type: 'TON',
            address: 'T1',
            tv: 'S5T#2S',
            presetMs: 2000,
            pinInRow: [
              {
                id: 'br_2',
                kind: 'BRANCH',
                branches: [
                  [
                    { id: 'el_8', kind: 'ELEMENT', type: 'NO', address: 'I0.4' },
                    {
                      id: 'br_2_nested',
                      kind: 'BRANCH',
                      branches: [
                        [{ id: 'el_9', kind: 'ELEMENT', type: 'NO', address: 'I0.6' }],
                        [{ id: 'el_10', kind: 'ELEMENT', type: 'NO', address: 'M0.0' }],
                      ],
                    },
                  ],
                  [{ id: 'el_11', kind: 'ELEMENT', type: 'NO', address: 'I0.5' }],
                ],
              },
            ],
            pinRRow: [],
          },
          { id: 'el_13', kind: 'ELEMENT', type: 'COIL', address: 'Q0.2' },
        ],
      },
      {
        id: 'net_4',
        title: 'AND Interlock (I0.1 & I0.2 → Q0.1)',
        comment: 'Series AND logic: I0.1 AND I0.2 energizes Q0.1.',
        nodes: [
          { id: 'el_14', kind: 'ELEMENT', type: 'NO', address: 'I0.1' },
          { id: 'el_15', kind: 'ELEMENT', type: 'NO', address: 'I0.2' },
          { id: 'el_16', kind: 'ELEMENT', type: 'COIL', address: 'Q0.1' },
        ],
      },
    ],
  },
  {
    id: 's5-timers-math',
    name: 'S5 Timers, Counters, Compare & Math Suite',
    summary: 'S_ODT on-delay, S_CU classic counter, ADD_I + CMP_GE comparator, and MOVE/WAND_W.',
    symbols: {
      'I0.0': 'RUN_TMR',
      'I0.1': 'CNT_UP',
      'I0.2': 'CNT_RST',
      'I0.3': 'DO_MATH',
      'Q0.0': 'ODT_DONE',
      'Q0.1': 'CNT_GT0',
      'Q0.2': 'LIMIT_HI',
      'T0': 'DELAY_3S',
      'C0': 'S5_COUNT',
    },
    words: { MW0: 8, MW2: 0, MW4: 0, MW6: 0 },
    networks: [
      {
        id: 'net_s5_1',
        title: 'Classic S5 On-Delay Timer (S_ODT)',
        comment: 'Hold I0.0 ON for 3s to energize T0 and Q0.0. I0.2 resets T0.',
        nodes: [
          {
            id: 'el_s5_2',
            kind: 'ELEMENT',
            type: 'S_ODT',
            address: 'T0',
            tv: 'S5T#3S',
            presetMs: 3000,
            pinSRow: [{ id: 'el_s5_1', kind: 'ELEMENT', type: 'NO', address: 'I0.0' }],
            pinRRow: [{ id: 'el_s5_2_r', kind: 'ELEMENT', type: 'NO', address: 'I0.2' }],
          },
          { id: 'el_s5_3', kind: 'ELEMENT', type: 'COIL', address: 'Q0.0' },
        ],
      },
      {
        id: 'net_s5_2',
        title: 'Classic S5 Counter (S_CU: Q=1 when CV > 0)',
        comment: 'Pulse I0.1 to count up C0; I0.2 resets to 0; Q0.1 turns ON when CV > 0.',
        nodes: [
          {
            id: 'el_s5_5',
            kind: 'ELEMENT',
            type: 'S_CU',
            address: 'C0',
            presetValue: 5,
            pinInRow: [{ id: 'el_s5_4', kind: 'ELEMENT', type: 'NO', address: 'I0.1' }],
            pinSRow: [{ id: 'el_s5_5_s', kind: 'ELEMENT', type: 'NO', address: 'I0.4' }],
            pinRRow: [{ id: 'el_s5_5_r', kind: 'ELEMENT', type: 'NO', address: 'I0.2' }],
          },
          { id: 'el_s5_6', kind: 'ELEMENT', type: 'COIL', address: 'Q0.1' },
        ],
      },
      {
        id: 'net_s5_3',
        title: 'Integer Math (ADD_I) + Comparator (CMP >=I)',
        comment: 'Pulse I0.3 to add MW0 + 5 → MW2, then check MW2 >= 10 to drive Q0.2.',
        nodes: [
          { id: 'el_s5_7', kind: 'ELEMENT', type: 'POS_BOX', address: 'I0.3', edgeBit: 'M1.0' },
          { id: 'el_s5_8', kind: 'ELEMENT', type: 'ADD_I', address: '', in1: 'MW0', in2: '5', out: 'MW2' },
        ],
      },
      {
        id: 'net_s5_4',
        title: 'Compare MW2 >= 10 → Q0.2',
        comment: 'Checks MW2 >= 10 in Words/TC rack.',
        nodes: [
          { id: 'el_s5_9', kind: 'ELEMENT', type: 'CMP_GE', address: '', in1: 'MW2', in2: '10' },
          { id: 'el_s5_10', kind: 'ELEMENT', type: 'COIL', address: 'Q0.2' },
        ],
      },
    ],
  },
  {
    id: 'jump-save-word',
    name: 'JMP / LBL, Midline (#), SAVE (BR) & Word Shift',
    summary: 'Conditional jump over NW2 when I0.0 is ON, midline output, SAVE to BR, and SHL_W.',
    symbols: {
      'I0.0': 'SKIP_NW2',
      'I0.1': 'TRIG_SHL',
      'M0.0': 'MID_FLAG',
      'Q0.0': 'NW2_OUT',
      'Q0.1': 'BR_COPY',
    },
    words: { MW0: 1, MW2: 0 },
    networks: [
      {
        id: 'net_j1',
        title: 'Conditional Jump to LBL1 + SAVE to BR',
        comment: 'When I0.0=1, writes M0.0 via MID, saves RLO to BR, and jumps to LBL1.',
        nodes: [
          { id: 'el_j1', kind: 'ELEMENT', type: 'NO', address: 'I0.0' },
          { id: 'el_j2', kind: 'ELEMENT', type: 'MID', address: 'M0.0' },
          { id: 'el_j3', kind: 'ELEMENT', type: 'SAVE', address: 'BR' },
          { id: 'el_j4', kind: 'ELEMENT', type: 'JMP', address: 'LBL1' },
        ],
      },
      {
        id: 'net_j2',
        title: 'Skipped When I0.0 = 1',
        comment: 'Only executes when I0.0 is OFF.',
        nodes: [
          { id: 'el_j5', kind: 'ELEMENT', type: 'NO', address: 'I0.1' },
          { id: 'el_j6', kind: 'ELEMENT', type: 'SHL_W', address: '', in1: 'MW0', in2: '2', out: 'MW2' },
          { id: 'el_j7', kind: 'ELEMENT', type: 'COIL', address: 'Q0.0' },
        ],
      },
      {
        id: 'net_j3',
        title: 'LBL1 Target Network (Reads BR)',
        comment: 'Jump lands here; contact BR mirrors saved RLO to Q0.1.',
        nodes: [
          { id: 'el_j8', kind: 'ELEMENT', type: 'LBL', address: 'LBL1' },
          { id: 'el_j9', kind: 'ELEMENT', type: 'NO', address: 'BR' },
          { id: 'el_j10', kind: 'ELEMENT', type: 'COIL', address: 'Q0.1' },
        ],
      },
    ],
  },
  {
    id: 'motor-latch',
    name: 'Classic Motor Seal-In (I0.0 / I0.1 → Q0.0)',
    summary: 'Single-network start/stop latching circuit with overload interlock.',
    symbols: {
      'I0.0': 'START_PB',
      'I0.1': 'STOP_PB',
      'I0.2': 'OVERLOAD',
      'Q0.0': 'MOTOR_KM1',
    },
    networks: [
      {
        id: 'net_m1',
        title: 'Main Motor Starter',
        comment: 'Press I0.0 to start Q0.0; press I0.1 or trip I0.2 to stop.',
        nodes: [
          {
            id: 'br_m1',
            kind: 'BRANCH',
            branches: [
              [{ id: 'el_m1', kind: 'ELEMENT', type: 'NO', address: 'I0.0' }],
              [{ id: 'el_m2', kind: 'ELEMENT', type: 'NO', address: 'Q0.0' }],
            ],
          },
          { id: 'el_m3', kind: 'ELEMENT', type: 'NC', address: 'I0.1' },
          { id: 'el_m4', kind: 'ELEMENT', type: 'NC', address: 'I0.2' },
          { id: 'el_m5', kind: 'ELEMENT', type: 'COIL', address: 'Q0.0' },
        ],
      },
    ],
  },
  {
    id: 'sr-rs-compare',
    name: 'SR vs RS Flip-Flop Priority Test',
    summary: 'Compare Reset-dominant SR (M0.0 → Q0.0) and Set-dominant RS (M0.1 → Q0.1) simultaneously.',
    symbols: {
      'I0.0': 'SET_SIG',
      'I0.1': 'RST_SIG',
      'M0.0': 'SR_BIT',
      'M0.1': 'RS_BIT',
      'Q0.0': 'SR_OUT',
      'Q0.1': 'RS_OUT',
    },
    networks: [
      {
        id: 'net_sr1',
        title: 'SR Flip-Flop (R1 Reset Dominant)',
        comment: 'When both I0.0 and I0.1 are ON, Q0.0 stays OFF.',
        nodes: [
          {
            id: 'el_sr2',
            kind: 'ELEMENT',
            type: 'SR',
            address: 'M0.0',
            pinSRow: [{ id: 'el_sr1', kind: 'ELEMENT', type: 'NO', address: 'I0.0' }],
            pinRRow: [{ id: 'el_sr1_r', kind: 'ELEMENT', type: 'NO', address: 'I0.1' }],
          },
          { id: 'el_sr3', kind: 'ELEMENT', type: 'COIL', address: 'Q0.0' },
        ],
      },
      {
        id: 'net_rs1',
        title: 'RS Flip-Flop (S1 Set Dominant)',
        comment: 'When both I0.0 and I0.1 are ON, Q0.1 stays ON.',
        nodes: [
          {
            id: 'el_rs2',
            kind: 'ELEMENT',
            type: 'RS',
            address: 'M0.1',
            pinRRow: [{ id: 'el_rs1', kind: 'ELEMENT', type: 'NO', address: 'I0.1' }],
            pinSRow: [{ id: 'el_rs1_s', kind: 'ELEMENT', type: 'NO', address: 'I0.0' }],
          },
          { id: 'el_rs3', kind: 'ELEMENT', type: 'COIL', address: 'Q0.1' },
        ],
      },
    ],
  },
  {
    id: 'f8-nested',
    name: 'F8 Multi-Level Branch-from-a-Branch',
    summary: 'Deeply nested parallel safety interlock logic demonstrating F8 recursive branches.',
    symbols: {
      'I0.0': 'KEY_SW',
      'I0.1': 'GATE_1',
      'I0.2': 'GATE_2',
      'I0.3': 'BYPASS',
      'I0.4': 'LIGHT_CURT',
      'I0.5': 'MAINT_KEY',
      'Q0.0': 'SAFE_RELAY',
    },
    networks: [
      {
        id: 'net_f8_1',
        title: 'Safety Relay Interlock Tree',
        comment: 'Branch inside a branch: (I0.0 AND (I0.1 OR (I0.2 AND I0.3))) OR (I0.4 AND I0.5).',
        nodes: [
          {
            id: 'br_f8_outer',
            kind: 'BRANCH',
            branches: [
              [
                { id: 'el_f8_1', kind: 'ELEMENT', type: 'NO', address: 'I0.0' },
                {
                  id: 'br_f8_mid',
                  kind: 'BRANCH',
                  branches: [
                    [{ id: 'el_f8_2', kind: 'ELEMENT', type: 'NO', address: 'I0.1' }],
                    [
                      { id: 'el_f8_3', kind: 'ELEMENT', type: 'NO', address: 'I0.2' },
                      { id: 'el_f8_4', kind: 'ELEMENT', type: 'NO', address: 'I0.3' },
                    ],
                  ],
                },
              ],
              [
                { id: 'el_f8_5', kind: 'ELEMENT', type: 'NO', address: 'I0.4' },
                { id: 'el_f8_6', kind: 'ELEMENT', type: 'NO', address: 'I0.5' },
              ],
            ],
          },
          { id: 'el_f8_7', kind: 'ELEMENT', type: 'COIL', address: 'Q0.0' },
        ],
      },
    ],
  },
  {
    id: 'batch-counter',
    name: 'Part Batch Counter (CTU + CTD + TOF)',
    summary: 'Counts 3 pulses on I0.0 using CTU C1, triggers Q0.0, and holds diverter Q0.1 with TOF.',
    symbols: {
      'I0.0': 'SENSOR_PE',
      'I0.1': 'CNT_RESET',
      'C1': 'BATCH_3',
      'T1': 'DIVERT_TOF',
      'Q0.0': 'BATCH_DONE',
      'Q0.1': 'DIVERTER',
    },
    networks: [
      {
        id: 'net_c1',
        title: 'Batch Counter (PV = 3)',
        comment: 'Toggle I0.0 three times to energize Q0.0. Toggle I0.1 to reset.',
        nodes: [
          {
            id: 'el_c2',
            kind: 'ELEMENT',
            type: 'CTU',
            address: 'C1',
            presetValue: 3,
            pinInRow: [{ id: 'el_c1', kind: 'ELEMENT', type: 'NO', address: 'I0.0' }],
            pinRRow: [{ id: 'el_c2_r', kind: 'ELEMENT', type: 'NO', address: 'I0.1' }],
          },
          { id: 'el_c3', kind: 'ELEMENT', type: 'COIL', address: 'Q0.0' },
        ],
      },
      {
        id: 'net_c2',
        title: 'Diverter Off-Delay Hold (3s)',
        comment: 'Holds Q0.1 energized for 3 seconds after batch completion.',
        nodes: [
          {
            id: 'el_c5',
            kind: 'ELEMENT',
            type: 'TOF',
            address: 'T1',
            tv: 'S5T#3S',
            presetMs: 3000,
            pinInRow: [{ id: 'el_c4', kind: 'ELEMENT', type: 'NO', address: 'Q0.0' }],
            pinRRow: [],
          },
          { id: 'el_c6', kind: 'ELEMENT', type: 'COIL', address: 'Q0.1' },
        ],
      },
    ],
  },
  {
    id: 'blank',
    name: 'Blank Project (1 Empty Network)',
    summary: 'Start fresh with a clean OB1 network ready for instructions.',
    symbols: { ...DEFAULT_SYMBOLS },
    networks: [
      {
        id: 'net_blank_1',
        title: 'Network 1',
        comment: '',
        nodes: [],
      },
    ],
  },
];
