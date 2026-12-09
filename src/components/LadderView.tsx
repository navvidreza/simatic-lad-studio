import React from 'react';
import {
  BoxPinKey,
  BranchNode,
  ElementNode,
  EvaluationResult,
  LadderNode,
  Network,
  SchematicTheme,
  SelectionTarget,
} from '../types/plc';
import {
  ALL_TIMER_TYPES,
  CMP_OPS,
  COMPARE_TYPES,
  CONVERT_TYPES,
  IEC_COUNTER_TYPES,
  IEC_TIMER_TYPES,
  S5_COUNTER_BOX_TYPES,
  S5_COUNTER_COIL_TYPES,
  S5_TIMER_BOX_TYPES,
  S5_TIMER_COIL_TYPES,
  getBoxPinSpecs,
  getTimerPresetMs,
  getTimerTV,
  isBlockType,
  isCoilType,
  isMultiPinBoxType,
} from '../engine/plcEngine';
import type { ProgramValidationSummary } from '../engine/siemensRules';
import { AlertCircle, AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react';

export type SelectOpenPanel = boolean | 'edit' | 'instructions';

interface LadderViewProps {
  networks: Network[];
  symbols: Record<string, string>;
  evaluation: EvaluationResult;
  validationSummary: ProgramValidationSummary;
  isRunning: boolean;
  selection: SelectionTarget;
  theme: SchematicTheme;
  onSelect: (target: SelectionTarget, openPanel?: SelectOpenPanel) => void;
  onAddParallelLeg: (networkId: string, branchId: string) => void;
  onRequestDeleteNetwork: (networkId: string) => void;
  onOpenSiemensRules: (networkId: string) => void;
  onNewNetwork?: () => void;
}

const WIRE_ON = '#22c55e';
const WIRE_OFF_DARK = '#64748b';
const WIRE_OFF_LIGHT = '#475569';

function fmtSec(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

function fmtNum(n?: number): string {
  if (n === undefined || !Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

function getCoilInnerLabel(type: ElementNode['type']): string {
  switch (type) {
    case 'COIL':
    case 'NCOIL':
      return '';
    case 'SET':
      return 'S';
    case 'RESET':
      return 'R';
    case 'MID':
      return '#';
    case 'POS_COIL':
      return 'P';
    case 'NEG_COIL':
      return 'N';
    case 'SAVE':
      return 'SAVE';
    case 'SP_COIL':
      return 'SP';
    case 'SE_COIL':
      return 'SE';
    case 'SD_COIL':
      return 'SD';
    case 'SS_COIL':
      return 'SS';
    case 'SF_COIL':
      return 'SF';
    case 'SC_COIL':
      return 'SC';
    case 'CU_COIL':
      return 'CU';
    case 'CD_COIL':
      return 'CD';
    case 'JMP':
      return 'JMP';
    case 'JMPN':
      return 'JMPN';
    default:
      return '';
  }
}

interface PinContext {
  ownerId: string;
  pinName: BoxPinKey;
}

interface ElementTileProps {
  el: ElementNode;
  networkId: string;
  pinContext?: PinContext;
  symbol?: string;
  pin2Symbol?: string;
  isSelected: boolean;
  isRunning: boolean;
  evaluation: EvaluationResult;
  theme: SchematicTheme;
  onSelect: (target: SelectionTarget, openPanel?: SelectOpenPanel) => void;
}

const ElementTile: React.FC<ElementTileProps> = ({
  el,
  networkId,
  pinContext,
  symbol,
  pin2Symbol,
  isSelected,
  isRunning,
  evaluation,
  theme,
  onSelect,
}) => {
  const power = evaluation.nodePower[el.id];
  const pIn = isRunning && Boolean(power?.powerIn);
  const pOut = isRunning && Boolean(power?.powerOut);
  const active = isRunning && Boolean(power?.active);
  const pin2On = isRunning && Boolean(power?.pin2Power);
  const pinSOn = isRunning && Boolean(power?.pinSPower);
  const pinCDOn = isRunning && Boolean(power?.pinCDPower);

  const wireOff = theme === 'dark' ? WIRE_OFF_DARK : WIRE_OFF_LIGHT;
  const strokeIn = pIn ? WIRE_ON : wireOff;
  const strokeOut = pOut ? WIRE_ON : wireOff;
  const strokeSymbol = active ? WIRE_ON : theme === 'dark' ? '#cbd5e1' : '#1e293b';

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelect(
      {
        networkId,
        nodeId: el.id,
        ...(pinContext ? { pinOwnerId: pinContext.ownerId, pinName: pinContext.pinName } : {}),
      },
      isSelected
    );
  };

  if (isBlockType(el.type)) {
    const isFlipFlop = el.type === 'SR' || el.type === 'RS';
    const isEdgeBox = el.type === 'POS_BOX' || el.type === 'NEG_BOX';
    const isS5Timer = S5_TIMER_BOX_TYPES.includes(el.type);
    const isIECTimer = IEC_TIMER_TYPES.includes(el.type);
    const isS5Counter = S5_COUNTER_BOX_TYPES.includes(el.type);
    const isIECCounter = IEC_COUNTER_TYPES.includes(el.type);
    const isCompare = COMPARE_TYPES.includes(el.type);
    const isUnary = el.type === 'MOVE' || CONVERT_TYPES.includes(el.type);

    const headerTitle = isEdgeBox
      ? el.type === 'POS_BOX'
        ? 'POS'
        : 'NEG'
      : isCompare
        ? `CMP ${CMP_OPS[el.type] || '=='}I`
        : el.type;

    const showTopAddr = isFlipFlop || isS5Timer || isIECTimer || isS5Counter || isIECCounter;
    const etMs = power?.etMs ?? evaluation.memory.timers[el.address]?.etMs ?? 0;
    const ptMs = power?.ptMs ?? getTimerPresetMs(el);
    const remainingMs = Math.max(0, ptMs - etMs);
    const cv = power?.cv ?? evaluation.memory.counters[el.address]?.cv ?? 0;
    const pv = el.presetValue ?? 5;

    const pinChipClass = (on: boolean) =>
      `text-[9px] font-mono font-semibold mr-1 px-1 py-0.5 rounded border leading-none ${
        on
          ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-300'
          : theme === 'dark'
            ? 'border-[#334863] bg-[#142030] text-slate-300'
            : 'border-slate-300 bg-slate-100 text-slate-700'
      }`;

    return (
      <button
        type="button"
        onClick={handleClick}
        className={`relative group flex flex-col items-center justify-center min-h-[82px] px-0.5 py-1 rounded-md transition-all cursor-pointer shrink-0 select-none ${
          isSelected
            ? 'ring-2 ring-sky-400 bg-sky-500/12'
            : theme === 'dark'
              ? 'hover:bg-slate-700/25'
              : 'hover:bg-slate-200/70'
        }`}
      >
        {/* Operand address above box (Flip-flops, Timers, Counters) */}
        {showTopAddr && (
          <span
            className={`text-[11px] font-mono font-bold leading-none mb-1 tabular-nums ${
              active
                ? 'text-emerald-400'
                : theme === 'dark'
                  ? 'text-sky-300'
                  : 'text-blue-700'
            }`}
          >
            {el.address}
          </span>
        )}

        <div className="flex items-start">
          {/* Left pin stubs */}
          <div className="flex flex-col items-end pt-[18px]">
            <div className="h-[2.5px] w-3" style={{ backgroundColor: strokeIn }} />

            {/* Lower Pin 2 stub for SR/RS/CTU/CTD/S5 Timers */}
            {(isFlipFlop || isIECCounter || (isS5Timer && el.pin2?.address)) && (
              <div className="flex items-center mt-[13px]">
                <span className={pinChipClass(pin2On)} title={pin2Symbol || el.pin2?.address}>
                  {el.pin2?.contactType === 'NC' ? '/' : ''}
                  {el.pin2?.address || '---'}
                </span>
                <div
                  className="h-[2px] w-2"
                  style={{ backgroundColor: pin2On ? WIRE_ON : wireOff }}
                />
              </div>
            )}

            {/* S5 Counter multi-pin stubs: S, R, and optional CD */}
            {isS5Counter && (
              <>
                <div className="flex items-center mt-[10px]">
                  <span className={pinChipClass(pinSOn)}>
                    {el.pinS?.contactType === 'NC' ? '/' : ''}
                    {el.pinS?.address || '---'}
                  </span>
                  <div
                    className="h-[2px] w-2"
                    style={{ backgroundColor: pinSOn ? WIRE_ON : wireOff }}
                  />
                </div>
                <div className="flex items-center mt-[7px]">
                  <span className={pinChipClass(pin2On)}>
                    {el.pin2?.contactType === 'NC' ? '/' : ''}
                    {el.pin2?.address || '---'}
                  </span>
                  <div
                    className="h-[2px] w-2"
                    style={{ backgroundColor: pin2On ? WIRE_ON : wireOff }}
                  />
                </div>
                {el.type === 'S_CUD' && (
                  <div className="flex items-center mt-[7px]">
                    <span className={pinChipClass(pinCDOn)}>
                      {el.pinCD?.contactType === 'NC' ? '/' : ''}
                      {el.pinCD?.address || '---'}
                    </span>
                    <div
                      className="h-[2px] w-2"
                      style={{ backgroundColor: pinCDOn ? WIRE_ON : wireOff }}
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {/* TIA Portal Instruction Box */}
          <div
            className={`min-w-[84px] max-w-[126px] rounded border overflow-hidden text-left shadow-sm ${
              active
                ? 'border-emerald-500/80'
                : theme === 'dark'
                  ? 'border-[#3e5675]'
                  : 'border-slate-400'
            } ${theme === 'dark' ? 'bg-[#19283b]' : 'bg-white'}`}
          >
            <div
              className={`px-1.5 py-0.5 text-center text-[10px] font-mono font-bold tracking-wide border-b whitespace-nowrap ${
                active
                  ? 'bg-emerald-600/90 text-white border-emerald-500'
                  : theme === 'dark'
                    ? 'bg-[#253b57] text-sky-100 border-[#39516f]'
                    : 'bg-[#1e3a5f] text-white border-slate-400'
              }`}
            >
              {headerTitle}
            </div>

            <div className="px-1.5 py-1 space-y-1 text-[9.5px] font-mono tabular-nums">
              {isFlipFlop && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pIn ? 'text-emerald-400 font-bold' : theme === 'dark' ? 'text-slate-300' : 'text-slate-700'}>
                      {el.type === 'SR' ? 'S' : 'R'}
                    </span>
                    <span className={pOut ? 'text-emerald-400 font-bold' : theme === 'dark' ? 'text-slate-300' : 'text-slate-700'}>
                      Q {active ? '1' : '0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pin2On ? 'text-emerald-400 font-bold' : theme === 'dark' ? 'text-slate-400' : 'text-slate-600'}>
                      {el.type === 'SR' ? 'R1' : 'S1'}
                    </span>
                    <span className="text-[8.5px] text-slate-500">
                      {el.type === 'SR' ? 'R-dom' : 'S-dom'}
                    </span>
                  </div>
                </>
              )}

              {isEdgeBox && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={theme === 'dark' ? 'text-sky-300' : 'text-blue-700'}>
                      IN:{el.address}
                    </span>
                    <span className={active ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                      Q {active ? '1' : '0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-slate-400">
                    <span>M:{el.edgeBit || 'M1.0'}</span>
                  </div>
                </>
              )}

              {isS5Timer && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pIn ? 'text-emerald-400 font-bold' : 'text-slate-300'}>S</span>
                    <span className={pOut ? 'text-emerald-400 font-bold' : 'text-slate-300'}>
                      Q {active ? '1' : '0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">{getTimerTV(el)}</span>
                    <span className={theme === 'dark' ? 'text-amber-300' : 'text-amber-700'}>
                      BI:{fmtSec(remainingMs)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-slate-400">
                    <span className={pin2On ? 'text-emerald-400 font-bold' : ''}>
                      R:{el.pin2?.address || '-'}
                    </span>
                    <span>ET:{fmtSec(etMs)}</span>
                  </div>
                </>
              )}

              {isIECTimer && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pIn ? 'text-emerald-400 font-bold' : 'text-slate-300'}>IN</span>
                    <span className={pOut ? 'text-emerald-400 font-bold' : 'text-slate-300'}>
                      Q {active ? '1' : '0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">{getTimerTV(el)}</span>
                    <span className={theme === 'dark' ? 'text-amber-300' : 'text-amber-700'}>
                      {fmtSec(etMs)}
                    </span>
                  </div>
                </>
              )}

              {isS5Counter && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pIn ? 'text-emerald-400 font-bold' : 'text-slate-300'}>
                      {el.type === 'S_CD' ? 'CD' : 'CU'}
                    </span>
                    <span className={pOut ? 'text-emerald-400 font-bold' : 'text-slate-300'}>
                      Q {active ? '1' : '0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pinSOn ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                      S (PV:{pv})
                    </span>
                    <span className={theme === 'dark' ? 'text-amber-300 font-bold' : 'text-amber-700 font-bold'}>
                      CV:{cv}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-slate-400">
                    <span className={pin2On ? 'text-emerald-400 font-bold' : ''}>R</span>
                    {el.type === 'S_CUD' && (
                      <span className={pinCDOn ? 'text-emerald-400 font-bold' : ''}>CD</span>
                    )}
                  </div>
                </>
              )}

              {isIECCounter && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pIn ? 'text-emerald-400 font-bold' : 'text-slate-300'}>
                      {el.type === 'CTD' ? 'CD' : 'CU'}
                    </span>
                    <span className={pOut ? 'text-emerald-400 font-bold' : 'text-slate-300'}>
                      Q {active ? '1' : '0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pin2On ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                      {el.type === 'CTD' ? 'LD' : 'R'}
                    </span>
                    <span className={theme === 'dark' ? 'text-amber-300 font-bold' : 'text-amber-700 font-bold'}>
                      {cv}/{pv}
                    </span>
                  </div>
                </>
              )}

              {isCompare && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={theme === 'dark' ? 'text-sky-300' : 'text-blue-700'}>
                      {el.in1 || 'MW0'}
                    </span>
                    <span className="text-slate-400">={fmtNum(power?.in1Val)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={theme === 'dark' ? 'text-sky-300' : 'text-blue-700'}>
                      {el.in2 || '10'}
                    </span>
                    <span className={active ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                      ={fmtNum(power?.in2Val)}
                    </span>
                  </div>
                </>
              )}

              {isUnary && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={theme === 'dark' ? 'text-sky-300' : 'text-blue-700'}>
                      IN:{el.in1 || 'MW0'}
                    </span>
                    <span className={theme === 'dark' ? 'text-amber-300' : 'text-amber-700'}>
                      {el.out || 'MW2'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">={fmtNum(power?.in1Val)}</span>
                    <span className={active ? 'text-emerald-400 font-bold' : 'text-slate-300'}>
                      ={fmtNum(power?.outVal ?? evaluation.memory.words[el.out || 'MW2'])}
                    </span>
                  </div>
                </>
              )}

              {!isFlipFlop &&
                !isEdgeBox &&
                !isS5Timer &&
                !isIECTimer &&
                !isS5Counter &&
                !isIECCounter &&
                !isCompare &&
                !isUnary && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className={theme === 'dark' ? 'text-sky-300' : 'text-blue-700'}>
                        1:{el.in1 || 'MW0'}
                      </span>
                      <span className={theme === 'dark' ? 'text-amber-300' : 'text-amber-700'}>
                        {el.out || 'MW2'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={theme === 'dark' ? 'text-sky-300' : 'text-blue-700'}>
                        2:{el.in2 || '1'}
                      </span>
                      <span className={active ? 'text-emerald-400 font-bold' : 'text-slate-300'}>
                        ={fmtNum(power?.outVal ?? evaluation.memory.words[el.out || 'MW2'])}
                      </span>
                    </div>
                  </>
                )}
            </div>
          </div>

          {/* Right output wire */}
          <div className="pt-[18px]">
            <div className="h-[2.5px] w-3" style={{ backgroundColor: strokeOut }} />
          </div>
        </div>

        {symbol && showTopAddr && (
          <span
            className={`text-[9px] font-mono truncate max-w-[100px] mt-0.5 ${
              theme === 'dark' ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {symbol}
          </span>
        )}
      </button>
    );
  }

  // Contacts & Coils
  const isCoil = isCoilType(el.type);
  const coilText = isCoil ? getCoilInnerLabel(el.type) : '';
  const isTimerCoil = S5_TIMER_COIL_TYPES.includes(el.type);
  const isCounterCoil = S5_COUNTER_COIL_TYPES.includes(el.type);

  const labelTop =
    el.type === 'NOT'
      ? 'NOT'
      : el.type === 'SAVE'
        ? 'BR'
        : el.type === 'P' || el.type === 'N'
          ? el.edgeBit || 'M1.0'
          : el.address || '???';

  let subMeta = symbol || '';
  if (el.type === 'POS_COIL' || el.type === 'NEG_COIL') {
    subMeta = `M:${el.edgeBit || 'M1.0'}`;
  } else if (isTimerCoil) {
    const t = evaluation.memory.timers[el.address];
    subMeta = `${getTimerTV(el)} ${fmtSec(t?.etMs ?? 0)}`;
  } else if (isCounterCoil) {
    const c = evaluation.memory.counters[el.address];
    subMeta = `PV:${el.presetValue ?? 5} CV:${c?.cv ?? 0}`;
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`relative group flex flex-col items-center justify-center min-h-[58px] min-w-[68px] px-0.5 py-1 rounded-md transition-all cursor-pointer shrink-0 select-none ${
        isSelected
          ? 'ring-2 ring-sky-400 bg-sky-500/15'
          : theme === 'dark'
            ? 'hover:bg-slate-700/25'
            : 'hover:bg-slate-200/70'
      }`}
    >
      <span
        className={`text-[11px] font-mono font-bold leading-none mb-1 tabular-nums ${
          active
            ? 'text-emerald-400'
            : theme === 'dark'
              ? isCoil
                ? 'text-amber-300'
                : 'text-sky-300'
              : isCoil
                ? 'text-amber-700'
                : 'text-blue-700'
        }`}
      >
        {labelTop}
      </span>

      <svg width="68" height="28" viewBox="0 0 68 28" className="overflow-visible">
        <line x1="0" y1="14" x2="20" y2="14" stroke={strokeIn} strokeWidth="2.5" />
        <line x1="48" y1="14" x2="68" y2="14" stroke={strokeOut} strokeWidth="2.5" />

        {el.type === 'NO' && (
          <>
            <line x1="20" y1="4" x2="20" y2="24" stroke={strokeSymbol} strokeWidth="2.4" />
            <line x1="48" y1="4" x2="48" y2="24" stroke={strokeSymbol} strokeWidth="2.4" />
          </>
        )}

        {el.type === 'NC' && (
          <>
            <line x1="20" y1="4" x2="20" y2="24" stroke={strokeSymbol} strokeWidth="2.4" />
            <line x1="48" y1="4" x2="48" y2="24" stroke={strokeSymbol} strokeWidth="2.4" />
            <line x1="25" y1="22" x2="43" y2="6" stroke={strokeSymbol} strokeWidth="2.2" />
          </>
        )}

        {(el.type === 'NOT' || el.type === 'LBL') && (
          <>
            <line x1="20" y1="4" x2="20" y2="24" stroke={strokeSymbol} strokeWidth="2.4" />
            <line x1="48" y1="4" x2="48" y2="24" stroke={strokeSymbol} strokeWidth="2.4" />
            <text
              x="34"
              y="18"
              textAnchor="middle"
              fill={strokeSymbol}
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              {el.type}
            </text>
          </>
        )}

        {(el.type === 'P' || el.type === 'N') && (
          <>
            <line x1="20" y1="4" x2="20" y2="24" stroke={strokeSymbol} strokeWidth="2.4" />
            <line x1="48" y1="4" x2="48" y2="24" stroke={strokeSymbol} strokeWidth="2.4" />
            <text
              x="34"
              y="18"
              textAnchor="middle"
              fill={strokeSymbol}
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
            >
              {el.type}
            </text>
          </>
        )}

        {isCoil && (
          <>
            <path
              d="M 24 4 A 12 12 0 0 0 24 24"
              fill="none"
              stroke={strokeSymbol}
              strokeWidth="2.4"
            />
            <path
              d="M 44 4 A 12 12 0 0 1 44 24"
              fill="none"
              stroke={strokeSymbol}
              strokeWidth="2.4"
            />
            {el.type === 'NCOIL' && (
              <line x1="26" y1="21" x2="42" y2="7" stroke={strokeSymbol} strokeWidth="2.1" />
            )}
            {coilText && (
              <text
                x="34"
                y="17.5"
                textAnchor="middle"
                fill={strokeSymbol}
                fontSize={coilText.length >= 4 ? '7.5' : coilText.length === 3 ? '8.5' : coilText.length === 2 ? '9.5' : '11'}
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
              >
                {coilText}
              </text>
            )}
          </>
        )}
      </svg>

      <span
        className={`text-[9px] font-mono leading-none mt-0.5 truncate max-w-[74px] h-[11px] ${
          theme === 'dark' ? 'text-slate-400' : 'text-slate-500'
        }`}
      >
        {subMeta}
      </span>
    </button>
  );
};

interface MultiPinBlockProps {
  el: ElementNode;
  networkId: string;
  symbols: Record<string, string>;
  evaluation: EvaluationResult;
  isRunning: boolean;
  selection: SelectionTarget;
  theme: SchematicTheme;
  onSelect: (target: SelectionTarget, openPanel?: SelectOpenPanel) => void;
  onAddParallelLeg: (networkId: string, branchId: string) => void;
  depth: number;
}

const MultiPinBlock: React.FC<MultiPinBlockProps> = ({
  el,
  networkId,
  symbols,
  evaluation,
  isRunning,
  selection,
  theme,
  onSelect,
  onAddParallelLeg,
  depth,
}) => {
  const power = evaluation.nodePower[el.id];
  const pIn = isRunning && Boolean(power?.powerIn);
  const pOut = isRunning && Boolean(power?.powerOut);
  const active = isRunning && Boolean(power?.active);
  const wireOff = theme === 'dark' ? WIRE_OFF_DARK : WIRE_OFF_LIGHT;

  const specs = getBoxPinSpecs(el.type);
  const isFlipFlop = el.type === 'SR' || el.type === 'RS';
  const isS5Timer = S5_TIMER_BOX_TYPES.includes(el.type);
  const isIECTimer = IEC_TIMER_TYPES.includes(el.type);
  const isS5Counter = S5_COUNTER_BOX_TYPES.includes(el.type);
  const isIECCounter = IEC_COUNTER_TYPES.includes(el.type);

  const etMs = power?.etMs ?? evaluation.memory.timers[el.address]?.etMs ?? 0;
  const ptMs = power?.ptMs ?? getTimerPresetMs(el);
  const remainingMs = Math.max(0, ptMs - etMs);
  const cv = power?.cv ?? evaluation.memory.counters[el.address]?.cv ?? 0;
  const pv = el.presetValue ?? 5;

  const isBoxSelected =
    selection.networkId === networkId &&
    selection.nodeId === el.id &&
    !selection.pinName;
  const isAnyBoxSelected =
    selection.networkId === networkId &&
    (selection.nodeId === el.id || selection.pinOwnerId === el.id);

  const symbol = symbols[el.address];
  const boxBorder = active
    ? 'border-emerald-500/85'
    : isAnyBoxSelected
      ? 'border-sky-400'
      : theme === 'dark'
        ? 'border-[#3e5675]'
        : 'border-slate-400';
  const boxBg = theme === 'dark' ? 'bg-[#19283b]' : 'bg-white';

  const selectBoxMain = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelect({ networkId, nodeId: el.id }, isBoxSelected ? 'edit' : false);
  };

  const selectPinRow =
    (pin: BoxPinKey, openPanel: SelectOpenPanel) => (e: React.MouseEvent) => {
      e.stopPropagation();
      onSelect({ networkId, nodeId: el.id, pinOwnerId: el.id, pinName: pin }, openPanel);
    };

  const getPinPower = (pin: BoxPinKey): boolean => {
    if (!isRunning) return false;
    if (pin === 'IN' || pin === 'CU') return Boolean(power?.pinInPower);
    if (pin === 'S') return Boolean(power?.pinSPower);
    if (pin === 'CD') return Boolean(power?.pinCDPower);
    return Boolean(power?.pinRPower ?? power?.pin2Power);
  };

  const getRowRightMeta = (rowIdx: number): React.ReactNode => {
    if (rowIdx === 0) {
      return (
        <span
          className={`font-bold ${
            pOut
              ? 'text-emerald-400'
              : theme === 'dark'
                ? 'text-slate-300'
                : 'text-slate-700'
          }`}
        >
          Q {active ? '1' : '0'}
        </span>
      );
    }
    if (rowIdx === 1) {
      if (isFlipFlop) {
        return (
          <span className="text-[8.5px] text-slate-500">
            {el.type === 'SR' ? 'R-dom' : 'S-dom'}
          </span>
        );
      }
      if (isS5Timer) {
        return (
          <span className={theme === 'dark' ? 'text-amber-300' : 'text-amber-700'}>
            BI:{fmtSec(remainingMs)}
          </span>
        );
      }
      if (isIECTimer) {
        return (
          <span className={theme === 'dark' ? 'text-amber-300' : 'text-amber-700'}>
            ET:{fmtSec(etMs)}
          </span>
        );
      }
      if (isS5Counter) {
        return (
          <span className={theme === 'dark' ? 'text-amber-300 font-bold' : 'text-amber-700 font-bold'}>
            CV:{cv}
          </span>
        );
      }
      if (isIECCounter) {
        return (
          <span className={theme === 'dark' ? 'text-amber-300 font-bold' : 'text-amber-700 font-bold'}>
            {cv}/{pv}
          </span>
        );
      }
    }
    if (rowIdx === 2 && isS5Counter) {
      return <span className="text-[8.5px] text-slate-400">PV:{pv}</span>;
    }
    return null;
  };

  const footerText = isFlipFlop
    ? el.type === 'SR'
      ? 'S→Set · R1→Rst'
      : 'R→Rst · S1→Set'
    : isS5Timer
      ? `${getTimerTV(el)} · ET:${fmtSec(etMs)}`
      : isIECTimer
        ? `PT ${getTimerTV(el)}`
        : isS5Counter
          ? `PV:${pv} · CV:${cv}`
          : `PV:${pv} · CV:${cv}`;

  return (
    <div className="inline-flex items-center shrink-0 select-none my-0.5">
      <div className="inline-grid grid-cols-[minmax(0,auto)_auto]">
        {/* Row 0 (38px): Address + Box Header bar */}
        <div />
        <div className="flex flex-col items-stretch">
          <button
            type="button"
            onClick={selectBoxMain}
            className="h-[18px] flex items-end justify-center pb-0.5 cursor-pointer"
          >
            <span
              className={`text-[11px] font-mono font-bold leading-none tabular-nums ${
                active
                  ? 'text-emerald-400'
                  : theme === 'dark'
                    ? 'text-sky-300'
                    : 'text-blue-700'
              }`}
            >
              {el.address}
            </span>
          </button>
          <button
            type="button"
            onClick={selectBoxMain}
            className={`h-[20px] min-w-[96px] px-2 flex items-center justify-center rounded-t border-t border-x text-[10px] font-mono font-bold tracking-wide cursor-pointer ${
              active
                ? 'bg-emerald-600/90 text-white border-emerald-500'
                : isAnyBoxSelected
                  ? 'bg-[#2a4a73] text-sky-100 border-sky-400'
                  : theme === 'dark'
                    ? 'bg-[#253b57] text-sky-100 border-[#3e5675]'
                    : 'bg-[#1e3a5f] text-white border-slate-400'
            }`}
          >
            {el.type}
          </button>
        </div>

        {/* Dynamic Pin Rows (2, 3, or 4 rows) */}
        {specs.map((spec, rowIdx) => {
          const isFirst = rowIdx === 0;
          const isLast = rowIdx === specs.length - 1;
          const rowNodes = el[spec.field] ?? [];
          const pinOn = getPinPower(spec.key);
          const leftBusColor = isFirst
            ? pIn
              ? WIRE_ON
              : wireOff
            : isRunning
              ? WIRE_ON
              : wireOff;
          const isPinSelected =
            selection.networkId === networkId &&
            selection.nodeId === el.id &&
            selection.pinOwnerId === el.id &&
            selection.pinName === spec.key;

          return (
            <React.Fragment key={`${el.id}_pin_${spec.key}`}>
              {/* Col 1: Editable Ladder Row feeding this pin */}
              <div className="flex items-stretch min-h-[58px]">
                <div className="relative w-3.5 shrink-0">
                  <div
                    className="absolute left-0 w-[2.5px]"
                    style={{
                      top: isFirst ? '50%' : 0,
                      bottom: isLast ? '50%' : 0,
                      backgroundColor: leftBusColor,
                    }}
                  />
                  <div
                    className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[2.5px]"
                    style={{ backgroundColor: leftBusColor }}
                  />
                </div>

                <div
                  onClick={selectPinRow(spec.key, false)}
                  className={`flex items-center flex-1 py-0.5 rounded-l transition-colors ${
                    isPinSelected
                      ? 'bg-sky-500/12 ring-1 ring-inset ring-sky-400/75'
                      : ''
                  }`}
                >
                  {rowNodes.length > 0 ? (
                    <SeriesRenderer
                      nodes={rowNodes}
                      networkId={networkId}
                      pinContext={{ ownerId: el.id, pinName: spec.key }}
                      symbols={symbols}
                      evaluation={evaluation}
                      isRunning={isRunning}
                      selection={selection}
                      theme={theme}
                      onSelect={onSelect}
                      onAddParallelLeg={onAddParallelLeg}
                      depth={depth + 1}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={selectPinRow(spec.key, 'instructions')}
                      className={`min-h-[44px] min-w-[56px] px-2 rounded-md border border-dashed text-[11px] font-mono font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        isPinSelected
                          ? 'border-sky-400 bg-sky-500/15 text-sky-200'
                          : theme === 'dark'
                            ? 'border-[#3a5272] bg-[#131e2c] text-slate-400 hover:border-sky-400/70'
                            : 'border-slate-400 bg-slate-50 text-slate-600'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{spec.label}</span>
                    </button>
                  )}
                  <div
                    className="flex-1 min-w-[12px] h-[2.5px]"
                    style={{ backgroundColor: pinOn ? WIRE_ON : wireOff }}
                  />
                </div>
              </div>

              {/* Col 2: Box Pin Cell */}
              <div
                onClick={selectBoxMain}
                className={`min-w-[96px] px-1.5 border-x flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums cursor-pointer ${boxBg} ${boxBorder} ${
                  isBoxSelected ? 'bg-sky-500/10' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={selectPinRow(spec.key, 'edit')}
                  title={`Edit ${spec.label} pin row`}
                  className={`min-h-[44px] min-w-[30px] px-1 -ml-1 rounded flex items-center justify-start font-bold cursor-pointer transition-colors ${
                    isPinSelected
                      ? 'text-sky-300 bg-sky-500/20'
                      : pinOn
                        ? 'text-emerald-400'
                        : theme === 'dark'
                          ? 'text-slate-200 hover:text-sky-300'
                          : 'text-slate-800 hover:text-blue-700'
                  }`}
                >
                  {spec.label}
                </button>
                {getRowRightMeta(rowIdx)}
              </div>
            </React.Fragment>
          );
        })}

        {/* Final Row (38px, matching Row 0 for exact vertical symmetry): Box footer + Symbol */}
        <div />
        <div className="flex flex-col items-stretch">
          <button
            type="button"
            onClick={selectBoxMain}
            className={`h-[20px] min-w-[96px] px-1.5 flex items-center justify-center rounded-b border-b border-x text-[8.5px] font-mono whitespace-nowrap cursor-pointer ${boxBg} ${boxBorder} ${
              theme === 'dark' ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {footerText}
          </button>
          <div className="h-[18px] flex items-start justify-center pt-0.5">
            {symbol && (
              <span
                className={`text-[9px] font-mono truncate max-w-[104px] leading-none ${
                  theme === 'dark' ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                {symbol}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Right Q output wire aligned with block centerline */}
      <div
        className="h-[2.5px] w-3.5 shrink-0"
        style={{ backgroundColor: pOut ? WIRE_ON : wireOff }}
      />
    </div>
  );
};

interface SeriesRendererProps {
  nodes: LadderNode[];
  networkId: string;
  pinContext?: PinContext;
  symbols: Record<string, string>;
  evaluation: EvaluationResult;
  isRunning: boolean;
  selection: SelectionTarget;
  theme: SchematicTheme;
  onSelect: (target: SelectionTarget, openPanel?: SelectOpenPanel) => void;
  onAddParallelLeg: (networkId: string, branchId: string) => void;
  depth?: number;
}

const SeriesRenderer: React.FC<SeriesRendererProps> = ({
  nodes,
  networkId,
  pinContext,
  symbols,
  evaluation,
  isRunning,
  selection,
  theme,
  onSelect,
  onAddParallelLeg,
  depth = 0,
}) => {
  const wireOff = theme === 'dark' ? WIRE_OFF_DARK : WIRE_OFF_LIGHT;

  return (
    <div className="inline-flex items-center shrink-0">
      {nodes.map((node, idx) => {
        if (node.kind === 'ELEMENT') {
          if (isMultiPinBoxType(node.type)) {
            return (
              <React.Fragment key={node.id}>
                {idx > 0 && (
                  <div
                    className="h-[2.5px] w-2 shrink-0"
                    style={{
                      backgroundColor:
                        isRunning && evaluation.nodePower[node.id]?.powerIn
                          ? WIRE_ON
                          : wireOff,
                    }}
                  />
                )}
                <MultiPinBlock
                  el={node}
                  networkId={networkId}
                  symbols={symbols}
                  evaluation={evaluation}
                  isRunning={isRunning}
                  selection={selection}
                  theme={theme}
                  onSelect={onSelect}
                  onAddParallelLeg={onAddParallelLeg}
                  depth={depth}
                />
              </React.Fragment>
            );
          }

          const isSelected =
            selection.networkId === networkId && selection.nodeId === node.id;
          return (
            <React.Fragment key={node.id}>
              {idx > 0 && (
                <div
                  className="h-[2.5px] w-2 shrink-0"
                  style={{
                    backgroundColor:
                      isRunning && evaluation.nodePower[node.id]?.powerIn
                        ? WIRE_ON
                        : wireOff,
                  }}
                />
              )}
              <ElementTile
                el={node}
                networkId={networkId}
                pinContext={pinContext}
                symbol={symbols[node.address]}
                pin2Symbol={node.pin2?.address ? symbols[node.pin2.address] : undefined}
                isSelected={isSelected}
                isRunning={isRunning}
                evaluation={evaluation}
                theme={theme}
                onSelect={onSelect}
              />
            </React.Fragment>
          );
        }

        const br: BranchNode = node;
        const brPower = evaluation.nodePower[br.id];
        const brInOn = isRunning && Boolean(brPower?.powerIn);
        const brOutOn = isRunning && Boolean(brPower?.powerOut);
        const isBranchClosed = br.closed !== false;
        const isBranchEndSelected =
          selection.networkId === networkId &&
          !selection.nodeId &&
          selection.branchId === br.id &&
          Boolean(selection.isBranchEnd);
        const closeLabelText = isBranchClosed
          ? br.closeLabel || 'end of rung'
          : 'unclosed';

        const handleTapBranchEnd = (e: React.MouseEvent) => {
          e.stopPropagation();
          onSelect(
            {
              networkId,
              nodeId: null,
              branchId: br.id,
              isBranchEnd: true,
              ...(pinContext
                ? {
                    pinOwnerId: pinContext.ownerId,
                    pinName: pinContext.pinName,
                  }
                : {}),
            },
            'edit'
          );
        };

        return (
          <React.Fragment key={br.id}>
            {idx > 0 && (
              <div
                className="h-[2.5px] w-2 shrink-0"
                style={{ backgroundColor: brInOn ? WIRE_ON : wireOff }}
              />
            )}

            <div className="inline-flex items-stretch shrink-0 relative mt-1 mb-7">
              <div className="flex flex-col relative">
                {br.branches.map((leg, legIdx) => {
                  const isFirst = legIdx === 0;
                  const isLast = legIdx === br.branches.length - 1;
                  const legKey = `${br.id}:${legIdx}`;
                  const legState = evaluation.branchLegPower[legKey];
                  const legInOn = isRunning && Boolean(legState?.powerIn);
                  const legOutOn = isRunning && Boolean(legState?.powerOut);
                  const isEmptyLeg = leg.length === 0;
                  const isEmptyLegSelected =
                    isEmptyLeg &&
                    selection.networkId === networkId &&
                    !selection.nodeId &&
                    selection.branchId === br.id &&
                    selection.legIndex === legIdx;

                  return (
                    <div
                      key={`${br.id}_leg_${legIdx}`}
                      className="flex items-stretch min-h-[60px]"
                    >
                      {/* Left split rail */}
                      <div className="relative w-3.5 shrink-0">
                        <div
                          className="absolute left-0 w-[2.5px]"
                          style={{
                            top: isFirst ? '50%' : 0,
                            bottom: isLast ? '50%' : 0,
                            backgroundColor: brInOn ? WIRE_ON : wireOff,
                          }}
                        />
                        <div
                          className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[2.5px]"
                          style={{
                            backgroundColor:
                              !isBranchClosed && !isFirst
                                ? wireOff
                                : legInOn
                                  ? WIRE_ON
                                  : wireOff,
                          }}
                        />
                      </div>

                      {/* Leg body */}
                      <div className="flex items-center flex-1 py-0.5">
                        {isEmptyLeg ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelect(
                                {
                                  networkId,
                                  nodeId: null,
                                  branchId: br.id,
                                  legIndex: legIdx,
                                  ...(pinContext
                                    ? {
                                        pinOwnerId: pinContext.ownerId,
                                        pinName: pinContext.pinName,
                                      }
                                    : {}),
                                },
                                'instructions'
                              );
                            }}
                            title="Tap to add an instruction or choose where to close this branch"
                            className={`min-h-[44px] min-w-[78px] px-2.5 rounded-md border border-dashed text-[11px] font-mono font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors shrink-0 ${
                              isEmptyLegSelected
                                ? 'border-sky-400 bg-sky-500/20 text-sky-200 ring-2 ring-sky-400/70'
                                : theme === 'dark'
                                  ? 'border-[#3a5272] bg-[#131e2c] text-slate-400 hover:border-sky-400/70 hover:text-sky-200'
                                  : 'border-slate-400 bg-slate-50 text-slate-600 hover:border-blue-500'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tap to add</span>
                          </button>
                        ) : (
                          <SeriesRenderer
                            nodes={leg}
                            networkId={networkId}
                            pinContext={pinContext}
                            symbols={symbols}
                            evaluation={evaluation}
                            isRunning={isRunning}
                            selection={selection}
                            theme={theme}
                            onSelect={onSelect}
                            onAddParallelLeg={onAddParallelLeg}
                            depth={depth + 1}
                          />
                        )}

                        {/* Trailing wire inside leg */}
                        {isBranchClosed || isFirst ? (
                          <div
                            className="flex-1 min-w-[10px] h-[2.5px]"
                            style={{
                              backgroundColor: legOutOn ? WIRE_ON : wireOff,
                            }}
                          />
                        ) : (
                          <div className="flex items-center shrink-0 pl-1">
                            <div
                              className="w-3 h-0 border-t-2 border-dashed"
                              style={{ borderColor: '#f59e0b' }}
                            />
                            <button
                              type="button"
                              onClick={handleTapBranchEnd}
                              title="Open branch — tap to choose where to connect / close"
                              className={`min-h-[36px] px-2 rounded-md border text-[10px] font-mono font-bold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                                isBranchEndSelected
                                  ? 'bg-amber-500/25 border-amber-400 text-amber-200 ring-2 ring-amber-400/70'
                                  : theme === 'dark'
                                    ? 'bg-amber-950/50 border-amber-500/70 text-amber-300 hover:bg-amber-900/60'
                                    : 'bg-amber-50 border-amber-500 text-amber-800 hover:bg-amber-100'
                              }`}
                            >
                              <span className="w-2 h-2 rounded-full border-2 border-current inline-block shrink-0" />
                              <span>Connect…</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Right closing rail (ONLY drawn when branch is closed; open branch has NO vertical closing wire) */}
                      {isBranchClosed ? (
                        <div className="relative w-4 shrink-0">
                          <div
                            className="absolute right-0 w-[2.5px]"
                            style={{
                              top: isFirst ? '50%' : 0,
                              bottom: isLast ? '50%' : 0,
                              backgroundColor: brOutOn ? WIRE_ON : wireOff,
                            }}
                          />
                          <div
                            className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[2.5px]"
                            style={{
                              backgroundColor: legOutOn ? WIRE_ON : wireOff,
                            }}
                          />
                          {/* Visible tappable join dot right on the closing point */}
                          {isFirst && (
                            <button
                              type="button"
                              onClick={handleTapBranchEnd}
                              title={`Branch closes ${closeLabelText} — tap to change closing point`}
                              aria-label={`Branch closes ${closeLabelText} — tap to change closing point`}
                              className="absolute -right-[16px] top-1/2 -translate-y-1/2 w-[34px] h-[34px] flex items-center justify-center cursor-pointer z-10 group"
                            >
                              <span
                                className={`w-3 h-3 rounded-full border-2 transition-transform group-hover:scale-125 ${
                                  isBranchEndSelected
                                    ? 'bg-sky-400 border-white ring-2 ring-sky-400/70 scale-125'
                                    : brOutOn
                                      ? 'bg-emerald-400 border-emerald-950 shadow-[0_0_6px_rgba(34,197,94,0.85)]'
                                      : theme === 'dark'
                                        ? 'bg-sky-500 border-[#0f1722]'
                                        : 'bg-blue-600 border-white'
                                }`}
                              />
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="relative w-3 shrink-0">
                          {isFirst && (
                            <div
                              className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[2.5px]"
                              style={{
                                backgroundColor: legOutOn ? WIRE_ON : wireOff,
                              }}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Compact per-branch closing point marker / handle aligned right beneath the branch end */}
              <button
                type="button"
                onClick={handleTapBranchEnd}
                title={
                  isBranchClosed
                    ? `Closes ${closeLabelText} — tap to change closing point`
                    : 'Branch is open (unclosed) — tap to choose closing point'
                }
                className={`absolute right-0 -bottom-6 min-h-[24px] px-2 py-0.5 rounded text-[9px] font-mono font-semibold flex items-center gap-1 cursor-pointer transition-colors border whitespace-nowrap z-10 ${
                  !isBranchClosed
                    ? isBranchEndSelected
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200 ring-1 ring-amber-400'
                      : theme === 'dark'
                        ? 'bg-amber-950/60 border-amber-600/60 text-amber-300 hover:border-amber-400'
                        : 'bg-amber-50 border-amber-400 text-amber-800 hover:bg-amber-100'
                    : isBranchEndSelected
                      ? 'bg-sky-500/25 border-sky-400 text-sky-200 ring-1 ring-sky-400'
                      : theme === 'dark'
                        ? 'bg-[#101c2c] border-[#2d4463] text-sky-300/90 hover:border-sky-400'
                        : 'bg-sky-50 border-sky-300 text-blue-700 hover:border-blue-500'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    !isBranchClosed
                      ? 'border border-current bg-transparent'
                      : brOutOn
                        ? 'bg-emerald-400'
                        : 'bg-current'
                  }`}
                />
                <span>
                  {isBranchClosed ? `closes ${closeLabelText}` : 'open · Connect…'}
                </span>
              </button>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};

function getNetworkHeaderRlo(net: Network, evaluation: EvaluationResult): boolean {
  const lastNode = net.nodes[net.nodes.length - 1];
  if (lastNode) {
    if (lastNode.kind === 'ELEMENT' && ALL_TIMER_TYPES.includes(lastNode.type)) {
      const p = evaluation.nodePower[lastNode.id];
      return Boolean(p?.pinInPower ?? p?.powerIn);
    }
    if (lastNode.kind === 'BRANCH') {
      const nonEmpty = lastNode.branches.filter((leg) => leg.length > 0);
      if (
        nonEmpty.length > 0 &&
        nonEmpty.every((leg) => {
          const tail = leg[leg.length - 1];
          return tail.kind === 'ELEMENT' && ALL_TIMER_TYPES.includes(tail.type);
        })
      ) {
        return Boolean(evaluation.nodePower[lastNode.id]?.powerIn);
      }
    }
  }
  return Boolean(evaluation.networkPowerOut[net.id]);
}

export const LadderView: React.FC<LadderViewProps> = ({
  networks,
  symbols,
  evaluation,
  validationSummary,
  isRunning,
  selection,
  theme,
  onSelect,
  onAddParallelLeg,
  onRequestDeleteNetwork,
  onOpenSiemensRules,
  onNewNetwork,
}) => {
  const wireOff = theme === 'dark' ? WIRE_OFF_DARK : WIRE_OFF_LIGHT;

  return (
    <main
      className={`flex-1 w-full max-w-full overflow-y-auto overflow-x-hidden tia-scroll ${
        theme === 'dark' ? 'bg-[#0f1722]' : 'bg-[#eef2f6]'
      }`}
    >
      <div className="w-full max-w-6xl mx-auto px-2 sm:px-4 py-2.5 space-y-2.5 pb-6">
        {networks.length === 0 ? (
          <div
            className={`rounded-xl border border-dashed p-6 text-center space-y-3 ${
              theme === 'dark'
                ? 'bg-[#15202e] border-[#2e435e] text-slate-200'
                : 'bg-white border-slate-300 text-slate-800'
            }`}
          >
            <p className="text-sm font-semibold">Empty Project — 0 Networks</p>
            <p className="text-xs text-slate-400">
              Add your first ladder network to start building from scratch.
            </p>
            {onNewNetwork && (
              <button
                type="button"
                onClick={onNewNetwork}
                className="min-h-[44px] px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white border border-sky-400/60 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>New Network</span>
              </button>
            )}
          </div>
        ) : (
          networks.map((net, idx) => {
          const isNetSelected = selection.networkId === net.id;
          const netOutOn = isRunning && Boolean(evaluation.networkPowerOut[net.id]);
          const netHeaderRloOn = isRunning && getNetworkHeaderRlo(net, evaluation);
          const errCount = validationSummary.errorCountByNetwork[net.id] ?? 0;
          const warnCount = validationSummary.warningCountByNetwork[net.id] ?? 0;
          const infoCount = validationSummary.infoCountByNetwork[net.id] ?? 0;

          return (
            <section
              key={net.id}
              onClick={() => onSelect({ networkId: net.id, nodeId: null })}
              className={`w-full rounded-lg border transition-colors overflow-hidden ${
                theme === 'dark'
                  ? isNetSelected
                    ? 'bg-[#162131] border-sky-500/60'
                    : 'bg-[#15202e] border-[#25364c]'
                  : isNetSelected
                    ? 'bg-white border-sky-600'
                    : 'bg-white border-slate-300'
              }`}
            >
              <div
                className={`px-3 py-2 flex items-center justify-between gap-2 border-b ${
                  theme === 'dark'
                    ? isNetSelected
                      ? 'bg-[#1c2c42] border-[#2e4461]'
                      : 'bg-[#1a2738] border-[#25364c]'
                    : isNetSelected
                      ? 'bg-sky-50 border-sky-200'
                      : 'bg-slate-100 border-slate-200'
                }`}
              >
                <div className="min-w-0 flex items-baseline gap-2">
                  <span
                    className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                      theme === 'dark' ? 'text-sky-400' : 'text-blue-700'
                    }`}
                  >
                    NW {idx + 1}
                  </span>
                  <h2
                    className={`text-xs sm:text-sm font-semibold truncate ${
                      theme === 'dark' ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    {net.title || `Network ${idx + 1}`}
                  </h2>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenSiemensRules(net.id);
                    }}
                    title={`Siemens LAD Rules: ${errCount} error(s), ${warnCount} warning(s), ${infoCount} note(s)`}
                    aria-label={`Siemens Rules for NW ${idx + 1}: ${errCount} errors, ${warnCount} warnings`}
                    className={`min-h-[30px] px-1.5 rounded-md border text-[10px] font-mono font-bold tabular-nums flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
                      errCount > 0
                        ? theme === 'dark'
                          ? 'bg-red-950/70 border-red-500/70 text-red-300 hover:bg-red-900/70'
                          : 'bg-red-50 border-red-400 text-red-700 hover:bg-red-100'
                        : warnCount > 0
                          ? theme === 'dark'
                            ? 'bg-amber-950/70 border-amber-500/70 text-amber-300 hover:bg-amber-900/70'
                            : 'bg-amber-50 border-amber-400 text-amber-800 hover:bg-amber-100'
                          : theme === 'dark'
                            ? 'bg-emerald-950/50 border-emerald-600/50 text-emerald-300 hover:bg-emerald-900/50'
                            : 'bg-emerald-50 border-emerald-400 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    {errCount > 0 ? (
                      <>
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{errCount}E</span>
                        {warnCount > 0 && <span className="text-amber-300">·{warnCount}W</span>}
                      </>
                    ) : warnCount > 0 ? (
                      <>
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>{warnCount}W</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>OK</span>
                      </>
                    )}
                  </button>
                  <span
                    className={`text-[11px] font-mono tabular-nums shrink-0 ${
                      isRunning
                        ? netHeaderRloOn
                          ? 'text-emerald-400 font-semibold'
                          : 'text-slate-400'
                        : 'text-slate-500'
                    }`}
                  >
                    {isRunning ? (netHeaderRloOn ? 'RLO 1' : 'RLO 0') : 'STOP'}
                  </span>
                  <button
                    type="button"
                    disabled={networks.length <= 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestDeleteNetwork(net.id);
                    }}
                    title={
                      networks.length <= 1
                        ? 'At least one network is required'
                        : `Delete Network NW ${idx + 1}`
                    }
                    aria-label={`Delete Network NW ${idx + 1}`}
                    className={`min-h-[36px] px-2.5 rounded-md border text-[11px] font-semibold flex items-center gap-1 transition-colors shrink-0 ${
                      networks.length <= 1
                        ? 'opacity-35 cursor-not-allowed bg-[#1b2432] border-[#2c3a4f] text-slate-500'
                        : theme === 'dark'
                          ? 'bg-red-600/85 hover:bg-red-500 text-white border-red-400/70 cursor-pointer'
                          : 'bg-red-600 hover:bg-red-700 text-white border-red-700 cursor-pointer'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              {net.comment && (
                <div
                  className={`px-3 py-1 text-[11px] leading-snug border-b ${
                    theme === 'dark'
                      ? 'text-slate-400 bg-[#131d2b] border-[#213044]'
                      : 'text-slate-600 bg-slate-50 border-slate-200'
                  }`}
                >
                  {net.comment}
                </div>
              )}

              <div className="w-full overflow-x-auto tia-scroll">
                <div className="flex items-stretch min-w-full px-2.5 py-3">
                  <div
                    className="w-[4px] rounded-full shrink-0 self-stretch min-h-[58px]"
                    style={{ backgroundColor: isRunning ? WIRE_ON : wireOff }}
                  />

                  <div className="flex items-center shrink-0">
                    <div
                      className="h-[2.5px] w-3"
                      style={{ backgroundColor: isRunning ? WIRE_ON : wireOff }}
                    />
                  </div>

                  {net.nodes.length === 0 ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect({ networkId: net.id, nodeId: null });
                      }}
                      className={`min-h-[46px] px-3.5 rounded-md border border-dashed text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                        isNetSelected
                          ? 'border-sky-400 bg-sky-500/10 text-sky-300'
                          : theme === 'dark'
                            ? 'border-[#364d6b] text-slate-400 hover:border-sky-400/60'
                            : 'border-slate-400 text-slate-500 hover:border-blue-500'
                      }`}
                    >
                      <Plus className="w-4 h-4" />
                      <span>Tap an instruction below to insert</span>
                    </button>
                  ) : (
                    <div className="flex items-center flex-1">
                      <SeriesRenderer
                        nodes={net.nodes}
                        networkId={net.id}
                        symbols={symbols}
                        evaluation={evaluation}
                        isRunning={isRunning}
                        selection={selection}
                        theme={theme}
                        onSelect={onSelect}
                        onAddParallelLeg={onAddParallelLeg}
                      />
                      <div
                        className="flex-1 min-w-[16px] h-[2.5px]"
                        style={{ backgroundColor: netOutOn ? WIRE_ON : wireOff }}
                      />
                    </div>
                  )}

                  <div
                    className={`w-[3px] rounded-full shrink-0 self-stretch min-h-[58px] ${
                      theme === 'dark' ? 'bg-[#334863]' : 'bg-slate-400'
                    }`}
                  />
                </div>
              </div>
            </section>
          );
        })
        )}
      </div>
    </main>
  );
};
