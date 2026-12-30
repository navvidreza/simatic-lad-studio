import React, { useEffect, useRef } from 'react';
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
import { splitTerminalCoil } from '../engine/ladderLayout';
import { AlertCircle, AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import { localizeNetworkTitle, translateBranchShortLabel } from '../i18n/translations';

export type SelectOpenPanel = boolean | 'edit' | 'instructions';

interface LadderViewProps {
  networks: Network[];
  symbols: Record<string, string>;
  evaluation: EvaluationResult;
  validationSummary: ProgramValidationSummary;
  isRunning: boolean;
  selection: SelectionTarget;
  highlightedNetworkId?: string | null;
  scrollTarget?: { networkId: string; seq: number } | null;
  theme: SchematicTheme;
  onSelect: (target: SelectionTarget, openPanel?: SelectOpenPanel) => void;
  onAddParallelLeg: (networkId: string, branchId: string) => void;
  onRequestDeleteNetwork: (networkId: string) => void;
  onOpenSiemensRules: (networkId: string) => void;
  onNewNetwork?: () => void;
}

const WIRE_ON_DARK = '#22C55E';
const WIRE_ON_LIGHT = '#16A34A';
const WIRE_OFF_DARK = '#4A5A6D';
const WIRE_OFF_LIGHT = '#64798F';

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

  const wireOn = theme === 'dark' ? WIRE_ON_DARK : WIRE_ON_LIGHT;
  const wireOff = theme === 'dark' ? WIRE_OFF_DARK : WIRE_OFF_LIGHT;
  const strokeIn = pIn ? wireOn : wireOff;
  const strokeOut = pOut ? wireOn : wireOff;
  const strokeSymbol = active ? wireOn : theme === 'dark' ? '#E8EAED' : '#19212C';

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
          ? 'border-[#22C55E] bg-[#22C55E] text-white'
          : theme === 'dark'
            ? 'border-[#2B3644] bg-[#131922] text-[#A7B0BC]'
            : 'border-[#A7B0BC] bg-[#F3F4F6] text-[#2B3644]'
      }`;

    return (
      <button
        type="button"
        onClick={handleClick}
        className={`relative group flex flex-col items-center justify-center min-h-[82px] px-0.5 py-1 rounded-md transition-all cursor-pointer shrink-0 select-none ${
          isSelected
            ? theme === 'dark'
              ? 'ring-2 ring-[#E8EAED] bg-[#2B3644]/45'
              : 'ring-2 ring-[#19212C] bg-[#E8EAED]/70'
            : theme === 'dark'
              ? 'hover:bg-[#2B3644]/30'
              : 'hover:bg-[#E8EAED]/60'
        }`}
      >
        {/* Operand address above box (Flip-flops, Timers, Counters) */}
        {showTopAddr && (
          <span
            className={`text-[11px] font-mono font-bold leading-none mb-1 tabular-nums ${
              active
                ? theme === 'dark'
                  ? 'text-[#22C55E]'
                  : 'text-[#22C55E]'
                : theme === 'dark'
                  ? 'text-[#E8EAED]'
                  : 'text-[#1E2733]'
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
                  style={{ backgroundColor: pin2On ? wireOn : wireOff }}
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
                    style={{ backgroundColor: pinSOn ? wireOn : wireOff }}
                  />
                </div>
                <div className="flex items-center mt-[7px]">
                  <span className={pinChipClass(pin2On)}>
                    {el.pin2?.contactType === 'NC' ? '/' : ''}
                    {el.pin2?.address || '---'}
                  </span>
                  <div
                    className="h-[2px] w-2"
                    style={{ backgroundColor: pin2On ? wireOn : wireOff }}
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
                      style={{ backgroundColor: pinCDOn ? wireOn : wireOff }}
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
                ? theme === 'dark'
                  ? 'border-[#22C55E]'
                  : 'border-[#22C55E]'
                : theme === 'dark'
                  ? 'border-[#3D4C5E]'
                  : 'border-[#A7B0BC]'
            } ${theme === 'dark' ? 'bg-[#131922]' : 'bg-white'}`}
          >
            <div
              className={`px-1.5 py-0.5 text-center text-[10px] font-mono font-bold tracking-wide border-b whitespace-nowrap ${
                active
                  ? 'bg-[#22C55E] text-white border-[#22C55E]'
                  : theme === 'dark'
                    ? 'bg-[#19212C] text-[#E8EAED] border-[#2B3644]'
                    : 'bg-[#2B3644] text-white border-[#A7B0BC]'
              }`}
            >
              {headerTitle}
            </div>

            <div className="px-1.5 py-1 space-y-1 text-[9.5px] font-mono tabular-nums">
              {isFlipFlop && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pIn ? (theme === 'dark' ? 'text-[#22C55E] font-bold' : 'text-[#22C55E] font-bold') : theme === 'dark' ? 'text-[#A7B0BC]' : 'text-[#2B3644]'}>
                      {el.type === 'SR' ? 'S' : 'R'}
                    </span>
                    <span className={pOut ? (theme === 'dark' ? 'text-[#22C55E] font-bold' : 'text-[#22C55E] font-bold') : theme === 'dark' ? 'text-[#A7B0BC]' : 'text-[#2B3644]'}>
                      Q {active ? '1' : '0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pin2On ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : theme === 'dark' ? 'text-[#A7B0BC]' : 'text-[#4A5A6D]'}>
                      {el.type === 'SR' ? 'R1' : 'S1'}
                    </span>
                    <span className="text-[8.5px] text-[#A7B0BC]">
                      {el.type === 'SR' ? 'R-dom' : 'S-dom'}
                    </span>
                  </div>
                </>
              )}

              {isEdgeBox && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'}>
                      IN:{el.address}
                    </span>
                    <span className={active ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : 'text-[#A7B0BC]'}>
                      Q {active ? '1' : '0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[#A7B0BC]">
                    <span>M:{el.edgeBit || 'M1.0'}</span>
                  </div>
                </>
              )}

              {isS5Timer && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pIn ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : 'text-[#A7B0BC]'}>S</span>
                    <span className={pOut ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : 'text-[#A7B0BC]'}>
                      Q {active ? '1' : '0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#A7B0BC]">{getTimerTV(el)}</span>
                    <span className={theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'}>
                      BI:{fmtSec(remainingMs)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[#A7B0BC]">
                    <span className={pin2On ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : ''}>
                      R:{el.pin2?.address || '-'}
                    </span>
                    <span>ET:{fmtSec(etMs)}</span>
                  </div>
                </>
              )}

              {isIECTimer && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pIn ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : 'text-[#A7B0BC]'}>IN</span>
                    <span className={pOut ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : 'text-[#A7B0BC]'}>
                      Q {active ? '1' : '0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#A7B0BC]">{getTimerTV(el)}</span>
                    <span className={theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'}>
                      {fmtSec(etMs)}
                    </span>
                  </div>
                </>
              )}

              {isS5Counter && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pIn ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : 'text-[#A7B0BC]'}>
                      {el.type === 'S_CD' ? 'CD' : 'CU'}
                    </span>
                    <span className={pOut ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : 'text-[#A7B0BC]'}>
                      Q {active ? '1' : '0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pinSOn ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : 'text-[#A7B0BC]'}>
                      S (PV:{pv})
                    </span>
                    <span className={theme === 'dark' ? 'text-[#E8EAED] font-bold' : 'text-[#19212C] font-bold'}>
                      CV:{cv}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[#A7B0BC]">
                    <span className={pin2On ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : ''}>R</span>
                    {el.type === 'S_CUD' && (
                      <span className={pinCDOn ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : ''}>CD</span>
                    )}
                  </div>
                </>
              )}

              {isIECCounter && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pIn ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : 'text-[#A7B0BC]'}>
                      {el.type === 'CTD' ? 'CD' : 'CU'}
                    </span>
                    <span className={pOut ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : 'text-[#A7B0BC]'}>
                      Q {active ? '1' : '0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={pin2On ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : 'text-[#A7B0BC]'}>
                      {el.type === 'CTD' ? 'LD' : 'R'}
                    </span>
                    <span className={theme === 'dark' ? 'text-[#E8EAED] font-bold' : 'text-[#19212C] font-bold'}>
                      {cv}/{pv}
                    </span>
                  </div>
                </>
              )}

              {isCompare && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'}>
                      {el.in1 || 'MW0'}
                    </span>
                    <span className="text-[#A7B0BC]">={fmtNum(power?.in1Val)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'}>
                      {el.in2 || '10'}
                    </span>
                    <span className={active ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : 'text-[#A7B0BC]'}>
                      ={fmtNum(power?.in2Val)}
                    </span>
                  </div>
                </>
              )}

              {isUnary && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className={theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'}>
                      IN:{el.in1 || 'MW0'}
                    </span>
                    <span className={theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'}>
                      {el.out || 'MW2'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#A7B0BC]">={fmtNum(power?.in1Val)}</span>
                    <span className={active ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#2B3644]'}>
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
                      <span className={theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'}>
                        1:{el.in1 || 'MW0'}
                      </span>
                      <span className={theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'}>
                        {el.out || 'MW2'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'}>
                        2:{el.in2 || '1'}
                      </span>
                      <span className={active ? (theme === 'dark' ? 'text-white font-bold' : 'text-[#131922] font-bold') : theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#2B3644]'}>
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
              theme === 'dark' ? 'text-[#A7B0BC]' : 'text-[#4A5A6D]'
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
          ? theme === 'dark'
            ? 'ring-2 ring-[#E8EAED] bg-[#2B3644]/45'
            : 'ring-2 ring-[#19212C] bg-[#E8EAED]/70'
          : theme === 'dark'
            ? 'hover:bg-[#2B3644]/30'
            : 'hover:bg-[#E8EAED]/60'
      }`}
    >
      <span
        className={`text-[11px] font-mono font-bold leading-none mb-1 tabular-nums ${
          active
            ? theme === 'dark'
              ? 'text-[#22C55E]'
              : 'text-[#22C55E]'
            : theme === 'dark'
              ? 'text-[#E8EAED]'
              : 'text-[#1E2733]'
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
        className={`text-[9px] font-mono leading-none mt-0.5 truncate max-w-[74px] h-[13px] ${
          theme === 'dark' ? 'text-[#A7B0BC]' : 'text-[#4A5A6D]'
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
  const { t } = useI18n();
  const power = evaluation.nodePower[el.id];
  const pIn = isRunning && Boolean(power?.powerIn);
  const pOut = isRunning && Boolean(power?.powerOut);
  const active = isRunning && Boolean(power?.active);
  const wireOn = theme === 'dark' ? WIRE_ON_DARK : WIRE_ON_LIGHT;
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
    ? theme === 'dark'
      ? 'border-[#22C55E]'
      : 'border-[#22C55E]'
    : isAnyBoxSelected
      ? theme === 'dark'
        ? 'border-[#E8EAED]'
        : 'border-[#19212C]'
      : theme === 'dark'
        ? 'border-[#3D4C5E]'
        : 'border-[#A7B0BC]';
  const boxBg = theme === 'dark' ? 'bg-[#131922]' : 'bg-white';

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
              ? theme === 'dark'
                ? 'text-[#22C55E]'
                : 'text-[#22C55E]'
              : theme === 'dark'
                ? 'text-[#A7B0BC]'
                : 'text-[#2B3644]'
          }`}
        >
          Q {active ? '1' : '0'}
        </span>
      );
    }
    if (rowIdx === 1) {
      if (isFlipFlop) {
        return (
          <span className="text-[8.5px] text-[#A7B0BC]">
            {el.type === 'SR' ? 'R-dom' : 'S-dom'}
          </span>
        );
      }
      if (isS5Timer) {
        return (
          <span className={theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'}>
            BI:{fmtSec(remainingMs)}
          </span>
        );
      }
      if (isIECTimer) {
        return (
          <span className={theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'}>
            ET:{fmtSec(etMs)}
          </span>
        );
      }
      if (isS5Counter) {
        return (
          <span className={theme === 'dark' ? 'text-[#E8EAED] font-bold' : 'text-[#19212C] font-bold'}>
            CV:{cv}
          </span>
        );
      }
      if (isIECCounter) {
        return (
          <span className={theme === 'dark' ? 'text-[#E8EAED] font-bold' : 'text-[#19212C] font-bold'}>
            {cv}/{pv}
          </span>
        );
      }
    }
    if (rowIdx === 2 && isS5Counter) {
      return <span className="text-[8.5px] text-[#A7B0BC]">PV:{pv}</span>;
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
      <div className="inline-grid grid-cols-[auto_auto]">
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
                  ? theme === 'dark'
                    ? 'text-[#22C55E]'
                    : 'text-[#22C55E]'
                  : theme === 'dark'
                    ? 'text-[#E8EAED]'
                    : 'text-[#19212C]'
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
                ? 'bg-[#22C55E] text-white border-[#22C55E]'
                : isAnyBoxSelected
                  ? 'bg-[#2B3644] text-white border-[#E8EAED]'
                  : theme === 'dark'
                    ? 'bg-[#19212C] text-[#E8EAED] border-[#3D4C5E]'
                    : 'bg-[#2B3644] text-white border-[#A7B0BC]'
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
              ? wireOn
              : wireOff
            : isRunning
              ? wireOn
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
                <div className="relative w-3.5 shrink-0 overflow-hidden">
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
                  className={`flex items-center flex-1 min-w-max py-0.5 rounded-l transition-colors ${
                    isPinSelected
                      ? theme === 'dark'
                        ? 'bg-[#2B3644]/50 ring-1 ring-inset ring-[#E8EAED]/75'
                        : 'bg-[#E8EAED] ring-1 ring-inset ring-[#19212C]/75'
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
                          ? 'border-[#E8EAED] bg-[#2B3644] text-white'
                          : theme === 'dark'
                            ? 'border-[#3D4C5E] bg-[#2B3644] text-[#E8EAED] hover:border-[#E8EAED]'
                            : 'border-[#A7B0BC] bg-[#F3F4F6] text-[#1E2733]'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{spec.label}</span>
                    </button>
                  )}
                  <div
                    className="flex-1 min-w-[12px] h-[2.5px]"
                    style={{ backgroundColor: pinOn ? wireOn : wireOff }}
                  />
                </div>
              </div>

              {/* Col 2: Box Pin Cell */}
              <div
                onClick={selectBoxMain}
                className={`min-w-[96px] px-1.5 border-x flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums cursor-pointer ${boxBg} ${boxBorder} ${
                  isBoxSelected ? (theme === 'dark' ? 'bg-[#2B3644]/35' : 'bg-[#E8EAED]/60') : ''
                }`}
              >
                <button
                  type="button"
                  onClick={selectPinRow(spec.key, 'edit')}
                  title={t('ladder.editPinTitle', { label: spec.label })}
                  className={`min-h-[44px] min-w-[30px] px-1 -ml-1 rounded flex items-center justify-start font-bold cursor-pointer transition-colors ${
                    isPinSelected
                      ? 'text-white bg-[#2B3644]'
                      : pinOn
                        ? theme === 'dark'
                          ? 'text-[#22C55E]'
                          : 'text-[#22C55E]'
                        : theme === 'dark'
                          ? 'text-[#E8EAED] hover:text-white'
                          : 'text-[#19212C] hover:text-black'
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
              theme === 'dark' ? 'text-[#A7B0BC]' : 'text-[#4A5A6D]'
            }`}
          >
            {footerText}
          </button>
          <div className="h-[18px] flex items-start justify-center pt-0.5">
            {symbol && (
              <span
                className={`text-[9px] font-mono truncate max-w-[104px] leading-none ${
                  theme === 'dark' ? 'text-[#A7B0BC]' : 'text-[#4A5A6D]'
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
        style={{ backgroundColor: pOut ? wireOn : wireOff }}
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
  const { t, lang, isRtl } = useI18n();
  const wireOn = theme === 'dark' ? WIRE_ON_DARK : WIRE_ON_LIGHT;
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
                          ? wireOn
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
                        ? wireOn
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
        const rawCloseLabel = isBranchClosed
          ? br.closeLabel || 'end of rung'
          : 'unclosed';
        const closeLabelText = translateBranchShortLabel(rawCloseLabel, lang);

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
                style={{ backgroundColor: brInOn ? wireOn : wireOff }}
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
                      <div className="relative w-3.5 shrink-0 overflow-hidden">
                        <div
                          className="absolute left-0 w-[2.5px]"
                          style={{
                            top: isFirst ? '50%' : 0,
                            bottom: isLast ? '50%' : 0,
                            backgroundColor: brInOn ? wireOn : wireOff,
                          }}
                        />
                        <div
                          className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[2.5px]"
                          style={{
                            backgroundColor:
                              !isBranchClosed && !isFirst
                                ? wireOff
                                : legInOn
                                  ? wireOn
                                  : wireOff,
                          }}
                        />
                      </div>

                      {/* Leg body */}
                      <div className="flex items-center flex-1 min-w-max py-0.5">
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
                            title={t('ladder.tapToAddTitle')}
                            className={`min-h-[44px] min-w-[78px] px-2.5 rounded-md border border-dashed text-[11px] font-mono font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors shrink-0 ${
                              isEmptyLegSelected
                                ? 'border-[#E8EAED] bg-[#2B3644] text-white ring-2 ring-[#E8EAED]/60'
                                : theme === 'dark'
                                  ? 'border-[#3D4C5E] bg-[#2B3644] text-[#E8EAED] hover:border-[#E8EAED] hover:text-white'
                                  : 'border-[#A7B0BC] bg-[#F3F4F6] text-[#1E2733] hover:border-[#19212C]'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span dir={isRtl ? 'rtl' : 'ltr'}>{t('ladder.tapToAdd')}</span>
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
                              backgroundColor: legOutOn ? wireOn : wireOff,
                            }}
                          />
                        ) : (
                          <div className="flex items-center shrink-0 pl-1">
                            <div
                              className="w-3 h-0 border-t-2 border-dashed"
                              style={{ borderColor: '#A7B0BC' }}
                            />
                            <button
                              type="button"
                              onClick={handleTapBranchEnd}
                              title={t('ladder.openBranchTitle')}
                              className={`min-h-[36px] px-2 rounded-md border text-[10px] font-mono font-bold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                                isBranchEndSelected
                                  ? 'bg-[#2B3644] border-[#E8EAED] text-white ring-2 ring-[#E8EAED]/60'
                                  : theme === 'dark'
                                    ? 'bg-[#2B3644] border-[#3D4C5E] text-[#E8EAED] hover:bg-[#364455]'
                                    : 'bg-[#E8EAED] border-[#A7B0BC] text-[#19212C] hover:bg-[#D1D5DB]'
                              }`}
                            >
                              <span className="w-2 h-2 rounded-full border-2 border-current inline-block shrink-0" />
                              <span dir={isRtl ? 'rtl' : 'ltr'}>{t('ladder.connect')}</span>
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
                              backgroundColor: brOutOn ? wireOn : wireOff,
                            }}
                          />
                          <div
                            className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[2.5px]"
                            style={{
                              backgroundColor: legOutOn ? wireOn : wireOff,
                            }}
                          />
                          {/* Visible tappable join dot right on the closing point */}
                          {isFirst && (
                            <button
                              type="button"
                              onClick={handleTapBranchEnd}
                              title={t('ladder.joinDotTitle', { label: closeLabelText })}
                              aria-label={t('ladder.joinDotTitle', { label: closeLabelText })}
                              className="absolute -right-[16px] top-1/2 -translate-y-1/2 w-[34px] h-[34px] flex items-center justify-center cursor-pointer z-10 group"
                            >
                              <span
                                className={`w-3 h-3 rounded-full border-2 transition-transform group-hover:scale-125 ${
                                  isBranchEndSelected
                                    ? 'bg-white border-[#131922] ring-2 ring-[#E8EAED] scale-125'
                                    : brOutOn
                                      ? 'bg-[#22C55E] border-[#131922]'
                                      : theme === 'dark'
                                        ? 'bg-[#A7B0BC] border-[#131922]'
                                        : 'bg-[#4A5A6D] border-white'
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
                                backgroundColor: legOutOn ? wireOn : wireOff,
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
                    ? t('ladder.chipTitleClosed', { label: closeLabelText })
                    : t('ladder.chipTitleOpen')
                }
                className={`absolute right-0 -bottom-6 min-h-[24px] px-2 py-0.5 rounded text-[9px] font-mono font-semibold flex items-center gap-1 cursor-pointer transition-colors border whitespace-nowrap z-10 ${
                  isBranchEndSelected
                    ? 'bg-[#2B3644] border-[#E8EAED] text-white ring-1 ring-[#E8EAED]'
                    : theme === 'dark'
                      ? 'bg-[#2B3644] border-[#3D4C5E] text-[#E8EAED] hover:border-[#E8EAED]'
                      : 'bg-[#E8EAED] border-[#A7B0BC] text-[#19212C] hover:border-[#19212C]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    !isBranchClosed
                      ? 'border border-current bg-transparent'
                      : brOutOn
                        ? 'bg-[#22C55E]'
                        : 'bg-current'
                  }`}
                />
                <span dir={isRtl ? 'rtl' : 'ltr'}>
                  {isBranchClosed
                    ? t('ladder.closesChip', { label: closeLabelText })
                    : t('ladder.openChip')}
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
  highlightedNetworkId = null,
  scrollTarget = null,
  theme,
  onSelect,
  onAddParallelLeg,
  onRequestDeleteNetwork,
  onOpenSiemensRules,
  onNewNetwork,
}) => {
  const { lang, t, isRtl } = useI18n();
  const wireOn = theme === 'dark' ? WIRE_ON_DARK : WIRE_ON_LIGHT;
  const wireOff = theme === 'dark' ? WIRE_OFF_DARK : WIRE_OFF_LIGHT;
  const networkRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (!scrollTarget?.networkId) return;
    const el = networkRefs.current[scrollTarget.networkId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [scrollTarget]);

  return (
    <main
      className={`flex-1 w-full max-w-full overflow-y-auto overflow-x-hidden tia-scroll ${
        theme === 'dark' ? 'bg-[#131922]' : 'bg-[#F3F4F6]'
      }`}
    >
      <div className="w-full max-w-6xl mx-auto px-2 sm:px-4 py-2.5 space-y-2.5 pb-6">
        {networks.length === 0 ? (
          <div
            className={`rounded-xl border border-dashed p-6 text-center space-y-3 ${
              theme === 'dark'
                ? 'bg-[#1E2733] border-[#3D4C5E] text-white'
                : 'bg-white border-[#A7B0BC] text-[#131922]'
            }`}
          >
            <p className="text-sm font-semibold">{t('ladder.emptyTitle')}</p>
            <p className={`text-xs ${theme === 'dark' ? 'text-[#A7B0BC]' : 'text-[#4A5A6D]'}`}>
              {t('ladder.emptySubtitle')}
            </p>
            {onNewNetwork && (
              <button
                type="button"
                onClick={onNewNetwork}
                className="min-h-[44px] px-4 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#E8EAED] shrink-0" />
                <span>{t('ladder.newNetwork')}</span>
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
          const isHighlighted = highlightedNetworkId === net.id;

          return (
            <section
              key={net.id}
              ref={(el) => {
                networkRefs.current[net.id] = el;
              }}
              onClick={() => onSelect({ networkId: net.id, nodeId: null })}
              className={`w-full min-w-0 rounded-lg border transition-all duration-300 overflow-hidden ${
                isHighlighted
                  ? errCount > 0
                    ? theme === 'dark'
                      ? 'bg-[#1E2733] border-[#EF4444] ring-2 ring-[#EF4444]/65 shadow-[0_0_20px_-4px_rgba(239,68,68,0.6)]'
                      : 'bg-white border-[#EF4444] ring-2 ring-[#EF4444]/65 shadow-[0_0_20px_-4px_rgba(239,68,68,0.45)]'
                    : theme === 'dark'
                      ? 'bg-[#1E2733] border-amber-400 ring-2 ring-amber-400/65 shadow-[0_0_20px_-4px_rgba(245,158,11,0.55)]'
                      : 'bg-white border-amber-500 ring-2 ring-amber-400/65 shadow-[0_0_20px_-4px_rgba(245,158,11,0.45)]'
                  : theme === 'dark'
                    ? isNetSelected
                      ? 'bg-[#1E2733] border-[#E8EAED]/65'
                      : 'bg-[#1E2733] border-[#2B3644]'
                    : isNetSelected
                      ? 'bg-white border-[#19212C]'
                      : 'bg-white border-[#A7B0BC]'
              }`}
            >
              <div
                className={`px-3 py-2 flex items-center justify-between gap-2 border-b ${
                  theme === 'dark'
                    ? isNetSelected
                      ? 'bg-[#19212C] border-[#3D4C5E]'
                      : 'bg-[#19212C] border-[#2B3644]'
                    : isNetSelected
                      ? 'bg-[#E8EAED] border-[#A7B0BC]'
                      : 'bg-[#F3F4F6] border-[#D1D5DB]'
                }`}
              >
                <div className="min-w-0 flex items-baseline gap-2">
                  <span
                    dir="ltr"
                    className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                      theme === 'dark' ? 'text-[#E8EAED]' : 'text-[#19212C]'
                    }`}
                  >
                    NW {idx + 1}
                  </span>
                  <h2
                    className={`text-xs sm:text-sm font-semibold truncate ${
                      theme === 'dark' ? 'text-white' : 'text-[#131922]'
                    }`}
                  >
                    {localizeNetworkTitle(net.title, idx + 1, lang)}
                  </h2>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenSiemensRules(net.id);
                    }}
                    title={t('ladder.rulesBadgeTitle', {
                      errors: errCount,
                      warnings: warnCount,
                      infos: infoCount,
                    })}
                    aria-label={t('ladder.rulesBadgeAria', {
                      index: idx + 1,
                      errors: errCount,
                      warnings: warnCount,
                    })}
                    className={`min-h-[30px] px-2 rounded-md border text-[10px] font-mono font-bold tabular-nums flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
                      errCount > 0 || warnCount > 0
                        ? 'bg-[#2B3644] border-[#E8EAED] text-white hover:bg-[#364455]'
                        : 'bg-[#2B3644] border-[#3D4C5E] text-[#E8EAED] hover:bg-[#364455]'
                    }`}
                  >
                    {errCount > 0 ? (
                      <>
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span dir="ltr">{errCount}E</span>
                        {warnCount > 0 && <span dir="ltr" className="text-[#A7B0BC]">·{warnCount}W</span>}
                      </>
                    ) : warnCount > 0 ? (
                      <>
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span dir="ltr">{warnCount}W</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>{t('ladder.ok')}</span>
                      </>
                    )}
                  </button>
                  <span
                    dir={isRunning || !isRtl ? 'ltr' : 'rtl'}
                    className={`min-h-[30px] px-2 rounded-md border text-[10px] font-mono font-semibold tabular-nums flex items-center shrink-0 ${
                      isRunning && netHeaderRloOn
                        ? 'bg-[#2B3644] border-[#E8EAED] text-white'
                        : 'bg-[#2B3644] border-[#3D4C5E] text-[#E8EAED]'
                    }`}
                  >
                    {isRunning ? (netHeaderRloOn ? 'RLO 1' : 'RLO 0') : t('topbar.stop')}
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
                        ? t('ladder.minOneNetTitle')
                        : t('ladder.deleteNetAria', { index: idx + 1 })
                    }
                    aria-label={t('ladder.deleteNetAria', { index: idx + 1 })}
                    className={`delete-button min-h-[36px] px-2.5 rounded-md border text-[11px] font-semibold flex items-center gap-1 transition-colors shrink-0 bg-[#EF4444] text-white border-[#EF4444] ${
                      networks.length <= 1
                        ? 'opacity-45 cursor-not-allowed'
                        : 'hover:opacity-90 cursor-pointer'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('ladder.delete')}</span>
                  </button>
                </div>
              </div>

              {net.comment && (
                <div
                  className={`px-3 py-1 text-[11px] leading-snug border-b ${
                    theme === 'dark'
                      ? 'text-[#A7B0BC] bg-[#19212C] border-[#2B3644]'
                      : 'text-[#4A5A6D] bg-[#F3F4F6] border-[#D1D5DB]'
                  }`}
                >
                  {net.comment}
                </div>
              )}

              <div dir="ltr" className="w-full overflow-x-auto tia-scroll">
                <div className="flex items-stretch min-w-full w-max pr-2.5 py-3">
                  <div
                    className={`sticky left-0 z-10 flex items-stretch shrink-0 pl-2.5 ${
                      theme === 'dark' ? 'bg-[#1E2733]' : 'bg-white'
                    }`}
                  >
                    <div
                      className="w-[4px] rounded-full shrink-0 self-stretch min-h-[58px]"
                      style={{ backgroundColor: isRunning ? wireOn : wireOff }}
                    />
                  </div>

                  <div className="flex items-center shrink-0">
                    <div
                      className="h-[2.5px] w-3"
                      style={{ backgroundColor: isRunning ? wireOn : wireOff }}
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
                          ? 'border-[#E8EAED] bg-[#2B3644] text-white'
                          : theme === 'dark'
                            ? 'border-[#3D4C5E] bg-[#2B3644]/60 text-[#E8EAED] hover:border-[#E8EAED]'
                            : 'border-[#A7B0BC] text-[#2B3644] hover:border-[#19212C]'
                      }`}
                    >
                      <Plus className="w-4 h-4" />
                      <span dir={isRtl ? 'rtl' : 'ltr'}>{t('ladder.tapToInsert')}</span>
                    </button>
                  ) : (
                    (() => {
                      // SIMATIC/TIA style: a terminal coil sits at the very end
                      // of the network (against the right rail) and everything
                      // before it keeps its normal size; wire fills the gap.
                      const { before, coil } = splitTerminalCoil(net.nodes, isCoilType);
                      if (!coil) {
                        return (
                          <div className="flex items-center flex-1 min-w-max">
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
                              style={{ backgroundColor: netOutOn ? wireOn : wireOff }}
                            />
                          </div>
                        );
                      }
                      const coilInOn =
                        isRunning && Boolean(evaluation.nodePower[coil.id]?.powerIn);
                      return (
                        <div className="flex items-center flex-1 min-w-0">
                          <SeriesRenderer
                            nodes={before}
                            networkId={net.id}
                            symbols={symbols}
                            evaluation={evaluation}
                            isRunning={isRunning}
                            selection={selection}
                            theme={theme}
                            onSelect={onSelect}
                            onAddParallelLeg={onAddParallelLeg}
                          />
                          {/* Filler wire only between elements: from the last
                              pre-coil element to the terminal coil. No wire
                              is drawn behind/through any element. */}
                          <div
                            aria-hidden
                            className="flex-1 min-w-[16px] h-[2.5px]"
                            style={{ backgroundColor: coilInOn ? wireOn : wireOff }}
                          />
                          <div className="shrink-0">
                            <SeriesRenderer
                              nodes={[coil]}
                              networkId={net.id}
                              symbols={symbols}
                              evaluation={evaluation}
                              isRunning={isRunning}
                              selection={selection}
                              theme={theme}
                              onSelect={onSelect}
                              onAddParallelLeg={onAddParallelLeg}
                            />
                          </div>
                        </div>
                      );
                    })()
                  )}

                  <div
                    className={`w-[3px] rounded-full shrink-0 self-stretch min-h-[58px] ${
                      theme === 'dark' ? 'bg-[#4A5A6D]' : 'bg-[#A7B0BC]'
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
