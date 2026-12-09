import React, { useState } from 'react';
import {
  BoxPinKey,
  ElementNode,
  ElementType,
  LadderNode,
  Network,
} from '../types/plc';
import {
  ALL_COUNTER_TYPES,
  ALL_TIMER_TYPES,
  BranchClosingInfo,
  COMPARE_TYPES,
  CONVERT_TYPES,
  IEC_TIMER_TYPES,
  JUMP_TYPES,
  MATH_INT_TYPES,
  MATH_REAL_TYPES,
  S5_TIMER_BOX_TYPES,
  WORD_LOGIC_TYPES,
  getBoxPinLabel,
  getBoxPinSpec,
  getBoxPinSpecs,
  getTimerTV,
  isMultiPinBoxType,
  normalizeAddress,
  parseS5T,
} from '../engine/plcEngine';
import { BranchClosePicker } from './BranchClosePicker';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  GitBranch,
  GitMerge,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';

interface EditDrawerProps {
  selectedNetwork: Network | null;
  selectedNetworkIndex: number;
  totalNetworks: number;
  selectedElement: ElementNode | null;
  selectedEmptyBranch?: {
    branchId: string;
    legIndex: number;
    pinOwner?: ElementNode;
    pinName?: BoxPinKey;
  } | null;
  isBranchEndSelected?: boolean;
  activeBranchClosingInfo?: BranchClosingInfo | null;
  parentBranchId: string | null;
  activeBoxPin?: BoxPinKey;
  pinParentContext?: { owner: ElementNode; pin: BoxPinKey } | null;
  symbols: Record<string, string>;
  onUpdateElement: (patch: Partial<ElementNode>) => void;
  onDeleteElement: () => void;
  onDeleteEmptyBranchLeg: () => void;
  onDeleteBranch: (branchId: string) => void;
  onDeleteChildInPin: (childId: string, ownerId: string, pin: BoxPinKey) => void;
  onMoveElement: (dir: 'left' | 'right') => void;
  onOpenBranchF8: () => void;
  onAddParallelLeg: (branchId: string) => void;
  onExtendBranchF9: () => void;
  onCloseBranchAt: (branchId: string, splitCount: number) => void;
  onUncloseBranch: (branchId: string) => void;
  onSelectBoxPin: (ownerId: string, pin: BoxPinKey | null) => void;
  onInsertIntoPin: (type: ElementType) => void;
  onClearBoxPin: (ownerId: string, pin: BoxPinKey) => void;
  onOpenInstructionsForPin: () => void;
  onSelectChildInPin: (childId: string, ownerId: string, pin: BoxPinKey) => void;
  onUpdateSymbol: (addr: string, label: string) => void;
  onUpdateNetwork: (patch: { title?: string; comment?: string }) => void;
  onMoveNetwork: (dir: 'up' | 'down') => void;
  onClearNetwork: () => void;
  onDeleteNetwork: () => void;
}

const CONTACT_FAMILY: ElementType[] = ['NO', 'NC', 'NOT', 'P', 'N', 'POS_BOX', 'NEG_BOX'];
const COIL_FAMILY: ElementType[] = [
  'COIL',
  'NCOIL',
  'MID',
  'SET',
  'RESET',
  'POS_COIL',
  'NEG_COIL',
  'SAVE',
];
const FLIPFLOP_FAMILY: ElementType[] = ['SR', 'RS'];
const MOVE_WORD_FAMILY: ElementType[] = ['MOVE', ...WORD_LOGIC_TYPES];

const TIMER_TV_PRESETS = ['S5T#500MS', 'S5T#1S', 'S5T#2S', 'S5T#3S', 'S5T#5S', 'S5T#10S'];
const WORD_QUICK_IN = ['MW0', 'MW2', 'MW4', 'MW6', 'IW0', '0', '1', '5', '10', 'C0'];
const WORD_QUICK_OUT = ['MW0', 'MW2', 'MW4', 'MW6', 'MW8', 'MW10'];
const LABEL_QUICK = ['LBL1', 'LBL2', 'LBL3', 'END'];

type PinTarget = 'main' | 'edge';

function getTypeFamily(type: ElementType): ElementType[] {
  if (CONTACT_FAMILY.includes(type)) return CONTACT_FAMILY;
  if (COIL_FAMILY.includes(type)) return COIL_FAMILY;
  if (FLIPFLOP_FAMILY.includes(type)) return FLIPFLOP_FAMILY;
  if (ALL_TIMER_TYPES.includes(type)) return ALL_TIMER_TYPES;
  if (ALL_COUNTER_TYPES.includes(type)) return ALL_COUNTER_TYPES;
  if (COMPARE_TYPES.includes(type)) return COMPARE_TYPES;
  if (CONVERT_TYPES.includes(type)) return CONVERT_TYPES;
  if (MATH_INT_TYPES.includes(type)) return MATH_INT_TYPES;
  if (MATH_REAL_TYPES.includes(type)) return MATH_REAL_TYPES;
  if (MOVE_WORD_FAMILY.includes(type)) return MOVE_WORD_FAMILY;
  if (JUMP_TYPES.includes(type)) return JUMP_TYPES;
  return [type];
}

function collectFlatElements(nodes: LadderNode[]): ElementNode[] {
  const out: ElementNode[] = [];
  for (const n of nodes) {
    if (n.kind === 'ELEMENT') {
      out.push(n);
    } else {
      n.branches.forEach((leg) => out.push(...collectFlatElements(leg)));
    }
  }
  return out;
}

function summarizePinExpression(nodes: LadderNode[]): string {
  if (nodes.length === 0) return 'Empty (unconnected = 0)';
  const fmt = (list: LadderNode[]): string =>
    list
      .map((n) => {
        if (n.kind === 'ELEMENT') {
          if (n.type === 'NC') return `/${n.address}`;
          if (n.type === 'NO') return n.address || '???';
          if (n.type === 'NOT') return 'NOT';
          if (n.in1 !== undefined) return `${n.type}(${n.in1}${n.in2 ? ',' + n.in2 : ''})`;
          return `${n.type} ${n.address || n.edgeBit || ''}`.trim();
        }
        const legs = n.branches.filter((l) => l.length > 0).map((l) => fmt(l));
        return legs.length > 1 ? `(${legs.join(' OR ')})` : legs[0] || '';
      })
      .filter(Boolean)
      .join(' AND ');
  return fmt(nodes);
}

export const EditDrawer: React.FC<EditDrawerProps> = ({
  selectedNetwork,
  selectedNetworkIndex,
  totalNetworks,
  selectedElement,
  selectedEmptyBranch,
  isBranchEndSelected,
  activeBranchClosingInfo,
  parentBranchId,
  activeBoxPin,
  pinParentContext,
  symbols,
  onUpdateElement,
  onDeleteElement,
  onDeleteEmptyBranchLeg,
  onDeleteBranch,
  onDeleteChildInPin,
  onMoveElement,
  onOpenBranchF8,
  onAddParallelLeg,
  onExtendBranchF9,
  onCloseBranchAt,
  onUncloseBranch,
  onSelectBoxPin,
  onInsertIntoPin,
  onClearBoxPin,
  onOpenInstructionsForPin,
  onSelectChildInPin,
  onUpdateSymbol,
  onUpdateNetwork,
  onMoveNetwork,
  onClearNetwork,
  onDeleteNetwork,
}) => {
  const [addrBank, setAddrBank] = useState<'I' | 'Q' | 'M' | 'T' | 'C'>('I');
  const [addrByte, setAddrByte] = useState<number>(0);
  const [pinTarget, setPinTarget] = useState<PinTarget>('main');
  const [wordField, setWordField] = useState<'in1' | 'in2' | 'out'>('in1');

  if (!selectedNetwork) {
    return (
      <div className="w-full shrink-0 bg-[#152234] border-t border-[#283c56] px-4 py-5 text-center text-xs text-slate-400">
        Tap any ladder element or network above to edit its properties.
      </div>
    );
  }

  // Branch Endpoint / Join Handle Inspector
  if (!selectedElement && !selectedEmptyBranch && isBranchEndSelected && activeBranchClosingInfo) {
    const pinCtx = activeBranchClosingInfo.pinContext;
    return (
      <div className="w-full shrink-0 bg-[#152234] border-t border-[#283c56] max-h-[50dvh] overflow-y-auto tia-scroll">
        <div className="w-full max-w-6xl mx-auto px-3 py-2.5 space-y-3">
          {pinCtx && (
            <button
              type="button"
              onClick={() => onSelectBoxPin(pinCtx.owner.id, pinCtx.pin)}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#101c2c] hover:bg-[#182940] border border-sky-500/40 text-xs font-semibold text-sky-200 flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <ChevronLeft className="w-4 h-4 shrink-0 text-sky-400" />
                <span className="truncate">
                  Back to {pinCtx.owner.type} {pinCtx.owner.address} ·{' '}
                  {getBoxPinLabel(pinCtx.owner.type, pinCtx.pin)} Pin
                </span>
              </span>
              <span className="text-[10px] font-mono text-slate-400 shrink-0">Pin Row</span>
            </button>
          )}

          <BranchClosePicker
            info={activeBranchClosingInfo}
            variant="full"
            onCloseAt={onCloseBranchAt}
            onUnclose={onUncloseBranch}
            onDeleteBranch={onDeleteBranch}
          />

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => onAddParallelLeg(activeBranchClosingInfo.branch.id)}
              className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#1a2b42] hover:bg-[#233856] text-slate-100 border border-[#354f70] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Parallel Leg</span>
            </button>
            <button
              type="button"
              onClick={() => onDeleteBranch(activeBranchClosingInfo.branch.id)}
              className="min-h-[44px] px-3 rounded-lg bg-red-600/90 hover:bg-red-500 text-white border border-red-400/70 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete Branch</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Empty F8 Parallel Branch Slot Inspector
  if (!selectedElement && selectedEmptyBranch) {
    return (
      <div className="w-full shrink-0 bg-[#152234] border-t border-[#283c56] max-h-[50dvh] overflow-y-auto tia-scroll">
        <div className="w-full max-w-6xl mx-auto px-3 py-2.5 space-y-3">
          {selectedEmptyBranch.pinOwner && selectedEmptyBranch.pinName && (
            <button
              type="button"
              onClick={() =>
                onSelectBoxPin(selectedEmptyBranch.pinOwner!.id, selectedEmptyBranch.pinName!)
              }
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#101c2c] hover:bg-[#182940] border border-sky-500/40 text-xs font-semibold text-sky-200 flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <ChevronLeft className="w-4 h-4 shrink-0 text-sky-400" />
                <span className="truncate">
                  Back to {selectedEmptyBranch.pinOwner.type} {selectedEmptyBranch.pinOwner.address} ·{' '}
                  {getBoxPinLabel(selectedEmptyBranch.pinOwner.type, selectedEmptyBranch.pinName)} Pin
                </span>
              </span>
              <span className="text-[10px] font-mono text-slate-400 shrink-0">Pin Row</span>
            </button>
          )}

          <div className="rounded-lg bg-[#0f1824] border border-sky-500/40 px-3 py-2.5 space-y-1">
            <div className="text-xs font-bold text-sky-200 flex items-center gap-1.5">
              <GitBranch className="w-4 h-4 text-sky-400" />
              <span>Empty Parallel Branch (Leg {selectedEmptyBranch.legIndex + 1})</span>
            </div>
            <p className="text-[11px] text-slate-400">
              An empty or unclosed branch does not energize anything. Pick an instruction to insert here, choose where this branch closes, or delete it.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onOpenInstructionsForPin}
              className="flex-1 min-h-[44px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              <span>Choose Instruction</span>
            </button>
            <button
              type="button"
              onClick={onDeleteEmptyBranchLeg}
              className="min-h-[44px] px-3 rounded-lg bg-red-600/90 hover:bg-red-500 text-white border border-red-400/70 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete Branch</span>
            </button>
          </div>

          {activeBranchClosingInfo && (
            <BranchClosePicker
              info={activeBranchClosingInfo}
              variant="full"
              deleteLabel="Delete Whole Branch"
              onCloseAt={onCloseBranchAt}
              onUnclose={onUncloseBranch}
              onDeleteBranch={onDeleteBranch}
            />
          )}
        </div>
      </div>
    );
  }

  if (selectedElement) {
    const el = selectedElement;
    const isTimer = ALL_TIMER_TYPES.includes(el.type);
    const isCounter = ALL_COUNTER_TYPES.includes(el.type);
    const isCompare = COMPARE_TYPES.includes(el.type);
    const isConvert = CONVERT_TYPES.includes(el.type);
    const isMove = el.type === 'MOVE';
    const isBinaryMath =
      MATH_INT_TYPES.includes(el.type) ||
      MATH_REAL_TYPES.includes(el.type) ||
      WORD_LOGIC_TYPES.includes(el.type);
    const isWordBox = isCompare || isConvert || isMove || isBinaryMath;
    const isJumpOrLabel = JUMP_TYPES.includes(el.type);
    const hasEdgeBit =
      el.type === 'P' ||
      el.type === 'N' ||
      el.type === 'POS_COIL' ||
      el.type === 'NEG_COIL' ||
      el.type === 'POS_BOX' ||
      el.type === 'NEG_BOX';
    const onlyEdgeBit = el.type === 'P' || el.type === 'N';
    const hasNoOperand = el.type === 'NOT' || el.type === 'SAVE';

    const boxPinSpecs = getBoxPinSpecs(el.type);
    const isMultiPinBox = boxPinSpecs.length > 0;

    // Determine valid operand tabs for single-operand + edge-bit elements
    const pinTabs: { id: PinTarget; label: string }[] = [];
    if (!hasNoOperand && !isWordBox && !isJumpOrLabel && !isMultiPinBox) {
      if (!onlyEdgeBit) {
        pinTabs.push({ id: 'main', label: `Main (${el.address || '-'})` });
      }
      if (hasEdgeBit) {
        pinTabs.push({ id: 'edge', label: `Edge (${el.edgeBit || 'M1.0'})` });
      }
    }

    const effectivePinTarget: PinTarget =
      pinTabs.some((t) => t.id === pinTarget)
        ? pinTarget
        : onlyEdgeBit
          ? 'edge'
          : 'main';

    const activeAddressTarget =
      effectivePinTarget === 'edge' ? el.edgeBit || 'M1.0' : el.address;

    const applyPickedAddress = (nextAddr: string) => {
      const normalized = normalizeAddress(nextAddr);
      if (effectivePinTarget === 'edge') {
        onUpdateElement({ edgeBit: normalized });
      } else {
        onUpdateElement({ address: normalized });
      }
    };

    const handleTypeSwitch = (nextType: ElementType) => {
      const patch: Partial<ElementNode> = { type: nextType };
      const prevPrimarySpec = getBoxPinSpecs(el.type).find((s) => s.isPrimary);
      const nextSpecs = getBoxPinSpecs(nextType);

      if (isMultiPinBoxType(nextType)) {
        // Initialize all target pin rows and carry over primary input row when switching types
        const prevPrimaryRow = prevPrimarySpec ? el[prevPrimarySpec.field] : undefined;
        for (const spec of nextSpecs) {
          if (el[spec.field] === undefined) {
            patch[spec.field] = [];
          }
        }
        const nextPrimarySpec = nextSpecs.find((s) => s.isPrimary);
        if (
          nextPrimarySpec &&
          prevPrimarySpec &&
          nextPrimarySpec.field !== prevPrimarySpec.field &&
          prevPrimaryRow &&
          prevPrimaryRow.length > 0 &&
          (!el[nextPrimarySpec.field] || el[nextPrimarySpec.field]!.length === 0)
        ) {
          patch[nextPrimarySpec.field] = prevPrimaryRow;
        }
        // Carry S5/IEC timer primary row cleanly
        if (S5_TIMER_BOX_TYPES.includes(nextType) && IEC_TIMER_TYPES.includes(el.type)) {
          patch.pinSRow = el.pinInRow ?? [];
        } else if (IEC_TIMER_TYPES.includes(nextType) && S5_TIMER_BOX_TYPES.includes(el.type)) {
          patch.pinInRow = el.pinSRow ?? [];
        }
      }

      if (ALL_TIMER_TYPES.includes(nextType)) {
        if (!el.address.startsWith('T')) patch.address = 'T0';
        if (!el.tv) patch.tv = getTimerTV(el);
        if (!el.presetMs) patch.presetMs = parseS5T(patch.tv, 3000);
      }
      if (ALL_COUNTER_TYPES.includes(nextType)) {
        if (!el.address.startsWith('C')) patch.address = 'C0';
        if (el.presetValue === undefined) patch.presetValue = 5;
      }
      if (
        (nextType === 'P' ||
          nextType === 'N' ||
          nextType === 'POS_COIL' ||
          nextType === 'NEG_COIL' ||
          nextType === 'POS_BOX' ||
          nextType === 'NEG_BOX') &&
        !el.edgeBit
      ) {
        patch.edgeBit = 'M1.0';
      }
      if (nextType === 'SAVE') patch.address = 'BR';
      if (
        (MATH_INT_TYPES.includes(nextType) ||
          MATH_REAL_TYPES.includes(nextType) ||
          WORD_LOGIC_TYPES.includes(nextType)) &&
        el.in2 === undefined
      ) {
        patch.in2 = '1';
      }
      onUpdateElement(patch);
    };

    const typeChoices = getTypeFamily(el.type);
    const quickAddresses =
      addrBank === 'T'
        ? Array.from({ length: 8 }, (_, i) => `T${addrByte * 8 + i}`)
        : addrBank === 'C'
          ? Array.from({ length: 8 }, (_, i) => `C${addrByte * 8 + i}`)
          : Array.from({ length: 8 }, (_, bit) => `${addrBank}${addrByte}.${bit}`);

    const summaryOperand = isWordBox
      ? `${el.in1 || 'MW0'}${el.in2 !== undefined ? `, ${el.in2}` : ''}${el.out ? ` → ${el.out}` : ''}`
      : onlyEdgeBit
        ? el.edgeBit || 'M1.0'
        : el.address || el.type;

    const activePinSpec =
      isMultiPinBox && activeBoxPin ? getBoxPinSpec(el.type, activeBoxPin) : undefined;
    const showingBoxPinTab = Boolean(activePinSpec);
    const activePinRow: LadderNode[] = activePinSpec ? (el[activePinSpec.field] ?? []) : [];
    const activePinFlatElements = showingBoxPinTab ? collectFlatElements(activePinRow) : [];

    return (
      <div className="w-full shrink-0 bg-[#152234] border-t border-[#283c56] max-h-[50dvh] overflow-y-auto tia-scroll">
        <div className="w-full max-w-6xl mx-auto px-3 py-2.5 space-y-3">
          {/* Breadcrumb when editing an element inside any multi-pin box pin row */}
          {pinParentContext && (
            <button
              type="button"
              onClick={() =>
                onSelectBoxPin(pinParentContext.owner.id, pinParentContext.pin)
              }
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#101c2c] hover:bg-[#182940] border border-sky-500/40 text-xs font-semibold text-sky-200 flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <ChevronLeft className="w-4 h-4 shrink-0 text-sky-400" />
                <span className="truncate">
                  Back to {pinParentContext.owner.type} {pinParentContext.owner.address} ·{' '}
                  {getBoxPinLabel(pinParentContext.owner.type, pinParentContext.pin)} Pin
                </span>
              </span>
              <span className="text-[10px] font-mono text-slate-400 shrink-0">Pin Row</span>
            </button>
          )}

          {/* Header & Delete */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-100 flex items-center gap-2">
                <span className="font-mono text-sky-300">{el.type}</span>
                <span className="text-slate-500">·</span>
                <span className="font-mono text-slate-200 truncate">{summaryOperand}</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Network {selectedNetworkIndex + 1} · {selectedNetwork.title}
              </p>
            </div>
            <button
              type="button"
              onClick={onDeleteElement}
              className="min-h-[44px] min-w-[44px] px-3 rounded-lg bg-red-600/90 hover:bg-red-500 text-white border border-red-400/70 flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete</span>
            </button>
          </div>

          {/* Generalized Main + Pin Tabs for ALL multi-pin boxes (SR/RS, Timers, Counters) */}
          {isMultiPinBox && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-[#0f1825] p-1 rounded-lg border border-[#24364e]">
              <button
                type="button"
                onClick={() => onSelectBoxPin(el.id, null)}
                className={`flex-1 min-h-[44px] px-2.5 rounded-md font-mono text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  !showingBoxPinTab
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-[#19283b]'
                }`}
              >
                Main ({el.address})
              </button>
              {boxPinSpecs.map((spec) => {
                const count = collectFlatElements(el[spec.field] ?? []).length;
                const isActive = activeBoxPin === spec.key;
                return (
                  <button
                    key={spec.key}
                    type="button"
                    onClick={() => onSelectBoxPin(el.id, spec.key)}
                    className={`flex-1 min-h-[44px] px-2.5 rounded-md font-mono text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-300 hover:bg-[#19283b]'
                    }`}
                  >
                    {spec.label} Pin ({count})
                  </button>
                );
              })}
            </div>
          )}

          {/* Generalized Multi-Pin Box Active Pin Row Builder Panel */}
          {showingBoxPinTab && activePinSpec && (
            <div className="space-y-2.5">
              <div className="rounded-lg bg-[#0f1824] border border-[#283c56] px-3 py-2 space-y-1">
                <div className="text-xs font-semibold text-sky-200">
                  {activePinSpec.label} Pin Row ({activePinSpec.desc})
                </div>
                <p className="text-[11px] font-mono text-slate-300 break-words">
                  {summarizePinExpression(activePinRow)}
                </p>
                <p className="text-[11px] text-slate-400">
                  Instructions toolbar and F8 OR Branch insert directly into this pin row.
                </p>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => onInsertIntoPin('NO')}
                  className="min-h-[44px] px-3 rounded-lg bg-[#1c2b40] hover:bg-[#243752] text-slate-100 border border-[#314764] font-mono text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>NO</span>
                </button>
                <button
                  type="button"
                  onClick={() => onInsertIntoPin('NC')}
                  className="min-h-[44px] px-3 rounded-lg bg-[#1c2b40] hover:bg-[#243752] text-slate-100 border border-[#314764] font-mono text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>NC</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenBranchF8}
                  className="min-h-[44px] px-3 rounded-lg bg-[#1d3454] hover:bg-[#26446e] text-sky-200 border border-sky-500/50 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <GitBranch className="w-4 h-4" />
                  <span>F8 OR Branch</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenInstructionsForPin}
                  className="min-h-[44px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Layers className="w-4 h-4" />
                  <span>All Instructions</span>
                </button>
                {activePinRow.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onClearBoxPin(el.id, activePinSpec.key)}
                    className="min-h-[44px] px-3 rounded-lg bg-red-600/90 hover:bg-red-500 text-white border border-red-400/70 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Pin</span>
                  </button>
                )}
              </div>

              {activePinFlatElements.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-400">
                    Tap an element in {activePinSpec.label} row to edit, or tap its red Delete button:
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {activePinFlatElements.map((child) => (
                      <div
                        key={child.id}
                        className="inline-flex items-stretch rounded-lg overflow-hidden border border-[#2f4562] bg-[#182436]"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectChildInPin(child.id, el.id, activePinSpec.key)}
                          className="min-h-[44px] px-3 hover:bg-[#22334a] font-mono text-xs font-semibold text-sky-200 cursor-pointer"
                        >
                          {child.type} {child.address || child.in1 || child.edgeBit || ''}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteChildInPin(child.id, el.id, activePinSpec.key)}
                          title={`Delete ${child.type} ${child.address || ''}`}
                          aria-label={`Delete ${child.type} ${child.address || ''}`}
                          className="min-h-[44px] min-w-[44px] px-2 bg-red-600/85 hover:bg-red-500 text-white border-l border-red-400/50 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Structural actions: F8 Branch, + Leg, F9 Extend, Move (hidden when a box pin tab is active) */}
          {!showingBoxPinTab && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={onOpenBranchF8}
                className="min-h-[44px] px-3 rounded-lg bg-[#1d3454] hover:bg-[#26446e] text-sky-200 border border-sky-500/50 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <GitBranch className="w-4 h-4" />
                <span>F8 Branch</span>
              </button>

              {parentBranchId && (
                <button
                  type="button"
                  onClick={() => onAddParallelLeg(parentBranchId)}
                  className="min-h-[44px] px-3 rounded-lg bg-[#1a2b42] hover:bg-[#233856] text-slate-100 border border-[#354f70] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Leg</span>
                </button>
              )}

              {parentBranchId && (
                <button
                  type="button"
                  onClick={onExtendBranchF9}
                  className="min-h-[44px] px-3 rounded-lg bg-[#1a2b42] hover:bg-[#233856] text-sky-200 border border-[#354f70] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <GitMerge className="w-4 h-4" />
                  <span>F9 Extend</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onMoveElement('left')}
                aria-label="Move element left"
                className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-[#1a2739] hover:bg-[#23344d] text-slate-200 border border-[#2f435e] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onMoveElement('right')}
                aria-label="Move element right"
                className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-[#1a2739] hover:bg-[#23344d] text-slate-200 border border-[#2f435e] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Branch Closing Point control whenever an element inside a branch is selected */}
          {!showingBoxPinTab && activeBranchClosingInfo && (
            <BranchClosePicker
              info={activeBranchClosingInfo}
              variant="full"
              onCloseAt={onCloseBranchAt}
              onUnclose={onUncloseBranch}
              onDeleteBranch={onDeleteBranch}
            />
          )}

          {/* Instruction Type Switcher (hidden when a box pin tab is active) */}
          {!showingBoxPinTab && (
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-400">Instruction Type</label>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {typeChoices.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTypeSwitch(t)}
                    className={`min-h-[44px] min-w-[54px] px-2.5 rounded-lg font-mono text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      el.type === t
                        ? 'bg-sky-600 text-white border-sky-400'
                        : 'bg-[#1a2739] text-slate-300 border-[#2e425c] hover:bg-[#23344c]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* JUMP / LABEL Editor */}
          {isJumpOrLabel && (
            <div className="space-y-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {el.type === 'LBL' ? 'Target Label Name' : 'Jump Destination Label'}
                </label>
                <input
                  type="text"
                  value={el.address}
                  onChange={(e) => onUpdateElement({ address: normalizeAddress(e.target.value) })}
                  placeholder="LBL1"
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#0f1824] border border-[#314764] text-sky-200 font-mono text-sm font-semibold focus:outline-none focus:border-sky-400"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {LABEL_QUICK.map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => onUpdateElement({ address: lbl })}
                    className={`min-h-[44px] px-3 rounded-lg font-mono text-xs font-semibold border shrink-0 cursor-pointer ${
                      el.address === lbl
                        ? 'bg-emerald-700/80 text-white border-emerald-400'
                        : 'bg-[#1a2739] text-slate-200 border-[#2f435e]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* WORD / COMPARE / CONVERT / MATH / MOVE Editor */}
          {isWordBox && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    {isConvert || isMove ? 'IN' : 'IN1'}
                  </label>
                  <input
                    type="text"
                    value={el.in1 ?? 'MW0'}
                    onFocus={() => setWordField('in1')}
                    onChange={(e) => onUpdateElement({ in1: normalizeAddress(e.target.value) })}
                    className={`w-full min-h-[44px] px-3 rounded-lg bg-[#0f1824] border font-mono text-sm font-semibold focus:outline-none ${
                      wordField === 'in1'
                        ? 'border-sky-400 text-sky-200'
                        : 'border-[#314764] text-slate-200'
                    }`}
                  />
                </div>

                {(isCompare || isBinaryMath) && (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">IN2</label>
                    <input
                      type="text"
                      value={el.in2 ?? '1'}
                      onFocus={() => setWordField('in2')}
                      onChange={(e) => onUpdateElement({ in2: normalizeAddress(e.target.value) })}
                      className={`w-full min-h-[44px] px-3 rounded-lg bg-[#0f1824] border font-mono text-sm font-semibold focus:outline-none ${
                        wordField === 'in2'
                          ? 'border-sky-400 text-sky-200'
                          : 'border-[#314764] text-slate-200'
                      }`}
                    />
                  </div>
                )}

                {!isCompare && (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">OUT (MW)</label>
                    <input
                      type="text"
                      value={el.out ?? 'MW2'}
                      onFocus={() => setWordField('out')}
                      onChange={(e) => onUpdateElement({ out: normalizeAddress(e.target.value) })}
                      className={`w-full min-h-[44px] px-3 rounded-lg bg-[#0f1824] border font-mono text-sm font-semibold focus:outline-none ${
                        wordField === 'out'
                          ? 'border-amber-400 text-amber-200'
                          : 'border-[#314764] text-amber-200'
                      }`}
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-slate-400">
                  Quick pick for <span className="font-mono text-sky-300">{wordField.toUpperCase()}</span>:
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(wordField === 'out' ? WORD_QUICK_OUT : WORD_QUICK_IN).map((tok) => (
                    <button
                      key={tok}
                      type="button"
                      onClick={() => onUpdateElement({ [wordField]: tok })}
                      className="min-h-[44px] px-3 rounded-lg bg-[#182436] hover:bg-[#22334a] text-slate-100 border border-[#2d415c] font-mono text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      {tok}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Edge-bit selector bar (for POS_COIL, NEG_COIL, POS_BOX, NEG_BOX) */}
          {pinTabs.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {pinTabs.map((pt) => (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => setPinTarget(pt.id)}
                  className={`min-h-[44px] px-3 rounded-lg font-mono text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                    effectivePinTarget === pt.id
                      ? 'bg-[#223957] text-sky-200 border-sky-400/70'
                      : 'bg-[#101a28] text-slate-400 border-[#24364e]'
                  }`}
                >
                  {pt.label}
                </button>
              ))}
            </div>
          )}

          {/* Bit / Timer / Counter Operand Address & Quick Keypad */}
          {!showingBoxPinTab && !hasNoOperand && !isWordBox && !isJumpOrLabel && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    {effectivePinTarget === 'edge' ? 'Edge Memory Bit' : 'Operand Address'}
                  </label>
                  <input
                    type="text"
                    value={activeAddressTarget}
                    onChange={(e) => applyPickedAddress(e.target.value)}
                    placeholder={isTimer ? 'T0' : isCounter ? 'C0' : 'I0.0'}
                    className="w-full min-h-[44px] px-3 rounded-lg bg-[#0f1824] border border-[#314764] text-sky-200 font-mono text-sm font-semibold focus:outline-none focus:border-sky-400"
                  />
                </div>
                {effectivePinTarget !== 'edge' && (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Symbol ({activeAddressTarget || '-'})
                    </label>
                    <input
                      type="text"
                      value={symbols[activeAddressTarget] || ''}
                      onChange={(e) =>
                        activeAddressTarget &&
                        onUpdateSymbol(activeAddressTarget, e.target.value.toUpperCase())
                      }
                      placeholder="e.g. MOTOR_1"
                      className="w-full min-h-[44px] px-3 rounded-lg bg-[#0f1824] border border-[#314764] text-slate-100 font-mono text-xs focus:outline-none focus:border-sky-400"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
                  <div className="flex items-center gap-1 shrink-0">
                    {(['I', 'Q', 'M', 'T', 'C'] as const).map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setAddrBank(b)}
                        className={`min-h-[40px] min-w-[40px] rounded-md font-mono text-xs font-bold border cursor-pointer ${
                          addrBank === b
                            ? 'bg-sky-600 text-white border-sky-400'
                            : 'bg-[#1a2739] text-slate-300 border-[#2e425c]'
                        }`}
                      >
                        {b}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => applyPickedAddress('BR')}
                      className={`min-h-[40px] px-2.5 rounded-md font-mono text-xs font-bold border cursor-pointer ${
                        activeAddressTarget === 'BR'
                          ? 'bg-emerald-700 text-white border-emerald-400'
                          : 'bg-[#1a2739] text-slate-300 border-[#2e425c]'
                      }`}
                    >
                      BR
                    </button>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {(addrBank === 'T' || addrBank === 'C' ? [0, 1] : [0, 1, 2, 3]).map((byte) => (
                      <button
                        key={byte}
                        type="button"
                        onClick={() => setAddrByte(byte)}
                        className={`min-h-[40px] px-2.5 rounded-md font-mono text-xs font-semibold border cursor-pointer ${
                          addrByte === byte
                            ? 'bg-[#254063] text-sky-200 border-sky-500/60'
                            : 'bg-[#182435] text-slate-400 border-[#2b3e57]'
                        }`}
                      >
                        {addrBank === 'T' || addrBank === 'C'
                          ? byte === 0
                            ? '0–7'
                            : '8–15'
                          : `B${byte}`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                  {quickAddresses.map((addr) => (
                    <button
                      key={addr}
                      type="button"
                      onClick={() => applyPickedAddress(addr)}
                      className={`min-h-[44px] rounded-lg font-mono text-xs font-semibold border transition-colors cursor-pointer tabular-nums ${
                        activeAddressTarget === addr
                          ? 'bg-emerald-700/80 text-white border-emerald-400'
                          : 'bg-[#182436] hover:bg-[#22334a] text-slate-200 border-[#2d415c]'
                      }`}
                    >
                      {addr}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Timer Preset TV / PT Editor (Main tab only) */}
          {!showingBoxPinTab && isTimer && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] text-slate-400">
                  Timer Value (TV / PT)
                </label>
                <input
                  type="text"
                  value={el.tv ?? getTimerTV(el)}
                  onChange={(e) => {
                    const tv = normalizeAddress(e.target.value);
                    onUpdateElement({ tv, presetMs: parseS5T(tv, el.presetMs ?? 3000) });
                  }}
                  placeholder="S5T#3S"
                  className="w-32 min-h-[38px] px-2.5 rounded-lg bg-[#0f1824] border border-[#314764] text-amber-300 font-mono text-xs font-bold focus:outline-none focus:border-sky-400"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {TIMER_TV_PRESETS.map((tvStr) => (
                  <button
                    key={tvStr}
                    type="button"
                    onClick={() =>
                      onUpdateElement({ tv: tvStr, presetMs: parseS5T(tvStr, 3000) })
                    }
                    className={`min-h-[44px] px-3 rounded-lg font-mono text-xs font-semibold border shrink-0 cursor-pointer ${
                      getTimerTV(el) === tvStr
                        ? 'bg-amber-600/80 text-white border-amber-400'
                        : 'bg-[#1a2739] text-slate-200 border-[#2f435e]'
                    }`}
                  >
                    {tvStr.replace('S5T#', '')}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Counter Preset PV Editor (Main tab only, 0..999) */}
          {!showingBoxPinTab && isCounter && (
            <div className="flex items-center justify-between gap-3 bg-[#101a28] px-3 py-2 rounded-lg border border-[#263850]">
              <span className="text-xs font-medium text-slate-300">Counter Preset (PV)</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateElement({ presetValue: Math.max(0, (el.presetValue ?? 5) - 1) })
                  }
                  className="min-h-[44px] min-w-[44px] rounded-lg bg-[#1d2e45] text-slate-100 border border-[#344d6e] font-bold text-base cursor-pointer"
                >
                  −
                </button>
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={el.presetValue ?? 5}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(999, parseInt(e.target.value, 10) || 0));
                    onUpdateElement({ presetValue: n });
                  }}
                  className="w-16 min-h-[44px] rounded-lg bg-[#0f1824] border border-[#314764] font-mono text-sm font-bold text-amber-300 text-center tabular-nums focus:outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateElement({ presetValue: Math.min(999, (el.presetValue ?? 5) + 1) })
                  }
                  className="min-h-[44px] min-w-[44px] rounded-lg bg-[#1d2e45] text-slate-100 border border-[#344d6e] font-bold text-base cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Network Inspector view
  return (
    <div className="w-full shrink-0 bg-[#152234] border-t border-[#283c56] max-h-[44dvh] overflow-y-auto tia-scroll">
      <div className="w-full max-w-6xl mx-auto px-3 py-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-sky-300 font-mono">
              Network {selectedNetworkIndex + 1} Properties
            </div>
            <p className="text-[11px] text-slate-400">
              Tap an element on the ladder to edit contacts, coils, timers, math, or flip-flops.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onMoveNetwork('up')}
              disabled={selectedNetworkIndex === 0}
              aria-label="Move network up"
              className="min-h-[44px] min-w-[44px] rounded-lg bg-[#1a2739] disabled:opacity-40 text-slate-200 border border-[#2f435e] flex items-center justify-center cursor-pointer"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onMoveNetwork('down')}
              disabled={selectedNetworkIndex >= totalNetworks - 1}
              aria-label="Move network down"
              className="min-h-[44px] min-w-[44px] rounded-lg bg-[#1a2739] disabled:opacity-40 text-slate-200 border border-[#2f435e] flex items-center justify-center cursor-pointer"
            >
              <ArrowDown className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Network Title</label>
            <input
              type="text"
              value={selectedNetwork.title}
              onChange={(e) => onUpdateNetwork({ title: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#0f1824] border border-[#314764] text-slate-100 text-xs font-medium focus:outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Comment</label>
            <input
              type="text"
              value={selectedNetwork.comment}
              onChange={(e) => onUpdateNetwork({ comment: e.target.value })}
              placeholder="Optional network documentation..."
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#0f1824] border border-[#314764] text-slate-200 text-xs focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClearNetwork}
            className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#1c2a3e] hover:bg-[#243650] text-slate-200 border border-[#314764] text-xs font-semibold cursor-pointer"
          >
            Clear Rung
          </button>
          <button
            type="button"
            onClick={onDeleteNetwork}
            disabled={totalNetworks <= 1}
            className="flex-1 min-h-[44px] px-3 rounded-lg bg-red-600/90 hover:bg-red-500 disabled:opacity-40 text-white border border-red-400/70 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete Network</span>
          </button>
        </div>
      </div>
    </div>
  );
};
