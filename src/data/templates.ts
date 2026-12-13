import { PresetProgram } from '../types/plc';

export const INDUSTRIAL_TEMPLATES: PresetProgram[] = [
  {
    id: 'tpl-direct-motor-seal-in',
    name: 'Direct motor start with seal-in',
    summary: 'Three-wire start/stop latch with Q0.0 seal-in contact and NC stop & thermal overload interlocks.',
    symbols: {
      'I0.0': 'START_PB',
      'I0.1': 'STOP_PB',
      'I0.2': 'OL_TRIP',
      'Q0.0': 'MOTOR_KM1',
    },
    networks: [
      {
        id: 'tpl_dm_net1',
        title: 'Direct-On-Line Motor Seal-In Circuit',
        comment: 'Pulse I0.0 to start MOTOR_KM1 (Q0.0); Q0.0 seals in until STOP_PB (I0.1) or OL_TRIP (I0.2) opens.',
        nodes: [
          {
            id: 'tpl_dm_br1',
            kind: 'BRANCH',
            branches: [
              [{ id: 'tpl_dm_e1', kind: 'ELEMENT', type: 'NO', address: 'I0.0' }],
              [{ id: 'tpl_dm_e2', kind: 'ELEMENT', type: 'NO', address: 'Q0.0' }],
            ],
            closed: true,
          },
          { id: 'tpl_dm_e3', kind: 'ELEMENT', type: 'NC', address: 'I0.1' },
          { id: 'tpl_dm_e4', kind: 'ELEMENT', type: 'NC', address: 'I0.2' },
          { id: 'tpl_dm_e5', kind: 'ELEMENT', type: 'COIL', address: 'Q0.0' },
        ],
      },
    ],
  },
  {
    id: 'tpl-star-delta',
    name: 'Star-delta starter',
    summary: 'Main contactor (Q0.0), 3s changeover TON timer (T1), and mutually interlocked Star (Q0.1) & Delta (Q0.2) contactors.',
    symbols: {
      'I0.0': 'START_PB',
      'I0.1': 'STOP_PB',
      'M0.0': 'RUN_LAT',
      'M0.1': 'SD_DONE',
      'T1': 'SD_3S',
      'Q0.0': 'MAIN_KM1',
      'Q0.1': 'STAR_KM2',
      'Q0.2': 'DELTA_KM3',
    },
    networks: [
      {
        id: 'tpl_sd_net1',
        title: 'Run Seal-In Latch (M0.0)',
        comment: 'Start with I0.0, stop with I0.1.',
        nodes: [
          {
            id: 'tpl_sd_br1',
            kind: 'BRANCH',
            branches: [
              [{ id: 'tpl_sd_e1', kind: 'ELEMENT', type: 'NO', address: 'I0.0' }],
              [{ id: 'tpl_sd_e2', kind: 'ELEMENT', type: 'NO', address: 'M0.0' }],
            ],
            closed: true,
          },
          { id: 'tpl_sd_e3', kind: 'ELEMENT', type: 'NC', address: 'I0.1' },
          { id: 'tpl_sd_e4', kind: 'ELEMENT', type: 'COIL', address: 'M0.0' },
        ],
      },
      {
        id: 'tpl_sd_net2',
        title: 'Main Contactor (Q0.0)',
        comment: 'Main contactor stays energized whenever RUN_LAT is ON.',
        nodes: [
          { id: 'tpl_sd_e5', kind: 'ELEMENT', type: 'NO', address: 'M0.0' },
          { id: 'tpl_sd_e6', kind: 'ELEMENT', type: 'COIL', address: 'Q0.0' },
        ],
      },
      {
        id: 'tpl_sd_net3',
        title: 'Star-to-Delta Changeover Timer (3s)',
        comment: 'T1 times 3 seconds before setting SD_DONE (M0.1).',
        nodes: [
          {
            id: 'tpl_sd_t1',
            kind: 'ELEMENT',
            type: 'TON',
            address: 'T1',
            tv: 'S5T#3S',
            presetMs: 3000,
            pinInRow: [{ id: 'tpl_sd_e7', kind: 'ELEMENT', type: 'NO', address: 'M0.0' }],
            pinRRow: [],
          },
          { id: 'tpl_sd_e8', kind: 'ELEMENT', type: 'COIL', address: 'M0.1' },
        ],
      },
      {
        id: 'tpl_sd_net4',
        title: 'Star Contactor (Q0.1) — Interlocked',
        comment: 'Active during startup before T1 finishes; interlocked with Delta Q0.2.',
        nodes: [
          { id: 'tpl_sd_e9', kind: 'ELEMENT', type: 'NO', address: 'M0.0' },
          { id: 'tpl_sd_e10', kind: 'ELEMENT', type: 'NC', address: 'M0.1' },
          { id: 'tpl_sd_e11', kind: 'ELEMENT', type: 'NC', address: 'Q0.2' },
          { id: 'tpl_sd_e12', kind: 'ELEMENT', type: 'COIL', address: 'Q0.1' },
        ],
      },
      {
        id: 'tpl_sd_net5',
        title: 'Delta Contactor (Q0.2) — Interlocked',
        comment: 'Active after T1 changeover; interlocked with Star Q0.1.',
        nodes: [
          { id: 'tpl_sd_e13', kind: 'ELEMENT', type: 'NO', address: 'M0.0' },
          { id: 'tpl_sd_e14', kind: 'ELEMENT', type: 'NO', address: 'M0.1' },
          { id: 'tpl_sd_e15', kind: 'ELEMENT', type: 'NC', address: 'Q0.1' },
          { id: 'tpl_sd_e16', kind: 'ELEMENT', type: 'COIL', address: 'Q0.2' },
        ],
      },
    ],
  },
  {
    id: 'tpl-forward-reverse',
    name: 'Forward-reverse motor',
    summary: 'Bidirectional reversing starter with hardware-style NC cross-interlocks (Q0.0 vs Q0.1) and shared stop/overload.',
    symbols: {
      'I0.0': 'FWD_PB',
      'I0.1': 'REV_PB',
      'I0.2': 'STOP_PB',
      'I0.3': 'OL_TRIP',
      'Q0.0': 'MTR_FWD',
      'Q0.1': 'MTR_REV',
    },
    networks: [
      {
        id: 'tpl_fr_net1',
        title: 'Forward Direction (Q0.0)',
        comment: 'Starts forward with I0.0 when Q0.1 Reverse is OFF and stop/overload are healthy.',
        nodes: [
          {
            id: 'tpl_fr_br1',
            kind: 'BRANCH',
            branches: [
              [{ id: 'tpl_fr_e1', kind: 'ELEMENT', type: 'NO', address: 'I0.0' }],
              [{ id: 'tpl_fr_e2', kind: 'ELEMENT', type: 'NO', address: 'Q0.0' }],
            ],
            closed: true,
          },
          { id: 'tpl_fr_e3', kind: 'ELEMENT', type: 'NC', address: 'I0.2' },
          { id: 'tpl_fr_e4', kind: 'ELEMENT', type: 'NC', address: 'I0.3' },
          { id: 'tpl_fr_e5', kind: 'ELEMENT', type: 'NC', address: 'Q0.1' },
          { id: 'tpl_fr_e6', kind: 'ELEMENT', type: 'COIL', address: 'Q0.0' },
        ],
      },
      {
        id: 'tpl_fr_net2',
        title: 'Reverse Direction (Q0.1)',
        comment: 'Starts reverse with I0.1 when Q0.0 Forward is OFF and stop/overload are healthy.',
        nodes: [
          {
            id: 'tpl_fr_br2',
            kind: 'BRANCH',
            branches: [
              [{ id: 'tpl_fr_e7', kind: 'ELEMENT', type: 'NO', address: 'I0.1' }],
              [{ id: 'tpl_fr_e8', kind: 'ELEMENT', type: 'NO', address: 'Q0.1' }],
            ],
            closed: true,
          },
          { id: 'tpl_fr_e9', kind: 'ELEMENT', type: 'NC', address: 'I0.2' },
          { id: 'tpl_fr_e10', kind: 'ELEMENT', type: 'NC', address: 'I0.3' },
          { id: 'tpl_fr_e11', kind: 'ELEMENT', type: 'NC', address: 'Q0.0' },
          { id: 'tpl_fr_e12', kind: 'ELEMENT', type: 'COIL', address: 'Q0.1' },
        ],
      },
    ],
  },
  {
    id: 'tpl-conveyor-sensors',
    name: 'Conveyor with sensors',
    summary: 'Auto-mode conveyor belt triggered by entry photo-eye (I0.2), stopped at exit sensor (I0.3), with 5-part batch counter (C1).',
    symbols: {
      'I0.0': 'AUTO_START',
      'I0.1': 'AUTO_STOP',
      'I0.2': 'ENTRY_PE',
      'I0.3': 'EXIT_PE',
      'I0.4': 'CNT_RST',
      'M0.0': 'CONV_EN',
      'C1': 'PART_CNT',
      'Q0.0': 'BELT_MTR',
      'Q0.1': 'BATCH_FULL',
    },
    networks: [
      {
        id: 'tpl_cv_net1',
        title: 'Conveyor System Enable (M0.0)',
        comment: 'Enable auto mode with I0.0, stop with I0.1.',
        nodes: [
          {
            id: 'tpl_cv_br1',
            kind: 'BRANCH',
            branches: [
              [{ id: 'tpl_cv_e1', kind: 'ELEMENT', type: 'NO', address: 'I0.0' }],
              [{ id: 'tpl_cv_e2', kind: 'ELEMENT', type: 'NO', address: 'M0.0' }],
            ],
            closed: true,
          },
          { id: 'tpl_cv_e3', kind: 'ELEMENT', type: 'NC', address: 'I0.1' },
          { id: 'tpl_cv_e4', kind: 'ELEMENT', type: 'COIL', address: 'M0.0' },
        ],
      },
      {
        id: 'tpl_cv_net2',
        title: 'Conveyor Belt Motor (Q0.0)',
        comment: 'Entry sensor I0.2 starts belt Q0.0; belt latches until exit sensor I0.3 detects the part.',
        nodes: [
          { id: 'tpl_cv_e5', kind: 'ELEMENT', type: 'NO', address: 'M0.0' },
          {
            id: 'tpl_cv_br2',
            kind: 'BRANCH',
            branches: [
              [{ id: 'tpl_cv_e6', kind: 'ELEMENT', type: 'NO', address: 'I0.2' }],
              [{ id: 'tpl_cv_e7', kind: 'ELEMENT', type: 'NO', address: 'Q0.0' }],
            ],
            closed: true,
          },
          { id: 'tpl_cv_e8', kind: 'ELEMENT', type: 'NC', address: 'I0.3' },
          { id: 'tpl_cv_e9', kind: 'ELEMENT', type: 'COIL', address: 'Q0.0' },
        ],
      },
      {
        id: 'tpl_cv_net3',
        title: 'Part Batch Counter (CTU C1, PV = 5)',
        comment: 'Counts exit sensor I0.3 pulses up to 5; energizes Q0.1 when full. I0.4 resets counter.',
        nodes: [
          {
            id: 'tpl_cv_c1',
            kind: 'ELEMENT',
            type: 'CTU',
            address: 'C1',
            presetValue: 5,
            pinInRow: [{ id: 'tpl_cv_e10', kind: 'ELEMENT', type: 'NO', address: 'I0.3' }],
            pinRRow: [{ id: 'tpl_cv_e11', kind: 'ELEMENT', type: 'NO', address: 'I0.4' }],
          },
          { id: 'tpl_cv_e12', kind: 'ELEMENT', type: 'COIL', address: 'Q0.1' },
        ],
      },
    ],
  },
  {
    id: 'tpl-traffic-light',
    name: 'Traffic light timer sequence',
    summary: 'Cyclic 3-phase traffic light controller (Green 4s -> Yellow 2s -> Red 4s) using cascaded TON timers T1–T3.',
    symbols: {
      'I0.0': 'CYCLE_RUN',
      'T1': 'TMR_GREEN',
      'T2': 'TMR_YELLOW',
      'T3': 'TMR_RED',
      'M0.0': 'GREEN_DONE',
      'M0.1': 'YEL_DONE',
      'M0.2': 'RED_DONE',
      'Q0.0': 'GREEN_LT',
      'Q0.1': 'YELLOW_LT',
      'Q0.2': 'RED_LT',
    },
    networks: [
      {
        id: 'tpl_tl_net1',
        title: 'Phase 1 Timer — Green (4s)',
        comment: 'Runs whenever I0.0 is ON until T3 completes and resets the cycle.',
        nodes: [
          {
            id: 'tpl_tl_t1',
            kind: 'ELEMENT',
            type: 'TON',
            address: 'T1',
            tv: 'S5T#4S',
            presetMs: 4000,
            pinInRow: [
              { id: 'tpl_tl_e1', kind: 'ELEMENT', type: 'NO', address: 'I0.0' },
              { id: 'tpl_tl_e2', kind: 'ELEMENT', type: 'NC', address: 'M0.2' },
            ],
            pinRRow: [],
          },
          { id: 'tpl_tl_e3', kind: 'ELEMENT', type: 'COIL', address: 'M0.0' },
        ],
      },
      {
        id: 'tpl_tl_net2',
        title: 'Phase 2 Timer — Yellow (2s)',
        comment: 'Starts after Green timer T1 finishes.',
        nodes: [
          {
            id: 'tpl_tl_t2',
            kind: 'ELEMENT',
            type: 'TON',
            address: 'T2',
            tv: 'S5T#2S',
            presetMs: 2000,
            pinInRow: [{ id: 'tpl_tl_e4', kind: 'ELEMENT', type: 'NO', address: 'M0.0' }],
            pinRRow: [],
          },
          { id: 'tpl_tl_e5', kind: 'ELEMENT', type: 'COIL', address: 'M0.1' },
        ],
      },
      {
        id: 'tpl_tl_net3',
        title: 'Phase 3 Timer — Red (4s)',
        comment: 'Starts after Yellow timer T2 finishes; resets cycle on completion.',
        nodes: [
          {
            id: 'tpl_tl_t3',
            kind: 'ELEMENT',
            type: 'TON',
            address: 'T3',
            tv: 'S5T#4S',
            presetMs: 4000,
            pinInRow: [{ id: 'tpl_tl_e6', kind: 'ELEMENT', type: 'NO', address: 'M0.1' }],
            pinRRow: [],
          },
          { id: 'tpl_tl_e7', kind: 'ELEMENT', type: 'COIL', address: 'M0.2' },
        ],
      },
      {
        id: 'tpl_tl_net4',
        title: 'Green Lamp Output (Q0.0)',
        comment: 'ON during the first 4 seconds of the cycle.',
        nodes: [
          { id: 'tpl_tl_e8', kind: 'ELEMENT', type: 'NO', address: 'I0.0' },
          { id: 'tpl_tl_e9', kind: 'ELEMENT', type: 'NC', address: 'M0.0' },
          { id: 'tpl_tl_e10', kind: 'ELEMENT', type: 'COIL', address: 'Q0.0' },
        ],
      },
      {
        id: 'tpl_tl_net5',
        title: 'Yellow Lamp Output (Q0.1)',
        comment: 'ON for 2 seconds between Green and Red.',
        nodes: [
          { id: 'tpl_tl_e11', kind: 'ELEMENT', type: 'NO', address: 'I0.0' },
          { id: 'tpl_tl_e12', kind: 'ELEMENT', type: 'NO', address: 'M0.0' },
          { id: 'tpl_tl_e13', kind: 'ELEMENT', type: 'NC', address: 'M0.1' },
          { id: 'tpl_tl_e14', kind: 'ELEMENT', type: 'COIL', address: 'Q0.1' },
        ],
      },
      {
        id: 'tpl_tl_net6',
        title: 'Red Lamp Output (Q0.2)',
        comment: 'ON for 4 seconds until T3 completes and restarts at Green.',
        nodes: [
          { id: 'tpl_tl_e15', kind: 'ELEMENT', type: 'NO', address: 'I0.0' },
          { id: 'tpl_tl_e16', kind: 'ELEMENT', type: 'NO', address: 'M0.1' },
          { id: 'tpl_tl_e17', kind: 'ELEMENT', type: 'COIL', address: 'Q0.2' },
        ],
      },
    ],
  },
];
