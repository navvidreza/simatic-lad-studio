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
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GitBranch,
  GitMerge,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import { localizeNetworkTitle, translatePinDesc } from '../i18n/translations';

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
  isMinimized?: boolean;
  onToggleMinimize?: () => void;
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

function summarizePinExpression(nodes: LadderNode[], emptyLabel: string): string {
  if (nodes.length === 0) return emptyLabel;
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
  isMinimized = false,
  onToggleMinimize,
}) => {
  const { lang, t, isRtl } = useI18n();
  const BackChevron = isRtl ? ChevronRight : ChevronLeft;
  const [addrBank, setAddrBank] = useState<'I' | 'Q' | 'M' | 'T' | 'C'>('I');
  const [addrByte, setAddrByte] = useState<number>(0);
  const [pinTarget, setPinTarget] = useState<PinTarget>('main');
  const [wordField, setWordField] = useState<'in1' | 'in2' | 'out'>('in1');

  const minimizeBtn = onToggleMinimize ? (
    <button
      type="button"
      onClick={onToggleMinimize}
      aria-expanded={true}
      aria-label={t('edit.minimizeAria')}
      className="shrink-0 min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
    >
      <ChevronDown className="w-4 h-4 text-[#E8EAED] shrink-0" />
      <span>{t('inst.minimize')}</span>
    </button>
  ) : null;

  if (isMinimized) {
    const summaryLabel = selectedElement
      ? `${selectedElement.type} ${selectedElement.address || selectedElement.in1 || selectedElement.edgeBit || ''}`.trim()
      : selectedEmptyBranch
        ? t('edit.emptyBranchSummary', { leg: selectedEmptyBranch.legIndex + 1 })
        : isBranchEndSelected
          ? t('edit.branchClosing')
          : selectedNetwork
            ? t('edit.networkPropsSummary', {
                index: selectedNetworkIndex + 1,
                title: selectedNetwork.title
                  ? localizeNetworkTitle(selectedNetwork.title, selectedNetworkIndex + 1, lang)
                  : t('edit.propertiesWord'),
              })
            : t('edit.inspector');
    return (
      <div className="w-full shrink-0 bg-[#23272C] border-t border-[#3A3F45] select-none">
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-expanded={false}
          aria-label={t('edit.expandAria')}
          className="w-full max-w-6xl mx-auto min-h-[44px] px-3 flex items-center justify-between gap-2 text-xs hover:bg-[#3A3F45]/60 active:bg-[#3A3F45] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-white whitespace-nowrap">
              {t('edit.panelTitle')}
            </span>
            <span className="text-[11px] font-mono text-[#9AA0A6] truncate">
              {summaryLabel}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[#E8EAED] font-semibold shrink-0 whitespace-nowrap">
            <ChevronUp className="w-4 h-4 shrink-0" />
            <span>{t('inst.expand')}</span>
          </span>
        </button>
      </div>
    );
  }

  if (!selectedNetwork) {
    return (
      <div className="w-full shrink-0 bg-[#23272C] border-t border-[#3A3F45] px-3 py-2">
        <div className="w-full max-w-6xl mx-auto flex items-center justify-between gap-2">
          <span className="text-xs text-[#9AA0A6]">{t('edit.tapElementHint')}</span>
          {minimizeBtn}
        </div>
      </div>
    );
  }

  // Branch Endpoint / Join Handle Inspector
  if (!selectedElement && !selectedEmptyBranch && isBranchEndSelected && activeBranchClosingInfo) {
    const pinCtx = activeBranchClosingInfo.pinContext;
    return (
      <div className="w-full shrink-0 bg-[#23272C] border-t border-[#3A3F45] max-h-[50dvh] overflow-y-auto tia-scroll">
        <div className="w-full max-w-6xl mx-auto px-3 py-2.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white font-mono">
                {t('edit.branchClosingPoint')}
              </div>
              <p className="text-[11px] text-[#9AA0A6] truncate">
                {t('edit.networkSubtitle', {
                  index: selectedNetworkIndex + 1,
                  title: localizeNetworkTitle(selectedNetwork.title, selectedNetworkIndex + 1, lang),
                })}
              </p>
            </div>
            {minimizeBtn}
          </div>

          {pinCtx && (
            <button
              type="button"
              onClick={() => onSelectBoxPin(pinCtx.owner.id, pinCtx.pin)}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] border border-[#4A5058] text-xs font-semibold text-[#E8EAED] flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <BackChevron className="w-4 h-4 shrink-0 text-[#E8EAED]" />
                <span className="truncate">
                  {t('edit.backToPin', {
                    type: pinCtx.owner.type,
                    addr: pinCtx.owner.address,
                    pin: getBoxPinLabel(pinCtx.owner.type, pinCtx.pin),
                  })}
                </span>
              </span>
              <span className="text-[10px] font-mono text-[#9AA0A6] shrink-0">
                {t('edit.pinRowBadge')}
              </span>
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
              className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('edit.addParallelLeg')}</span>
            </button>
            <button
              type="button"
              onClick={() => onDeleteBranch(activeBranchClosingInfo.branch.id)}
              className="delete-button min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>{t('edit.deleteBranch')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Empty F8 Parallel Branch Slot Inspector
  if (!selectedElement && selectedEmptyBranch) {
    return (
      <div className="w-full shrink-0 bg-[#23272C] border-t border-[#3A3F45] max-h-[50dvh] overflow-y-auto tia-scroll">
        <div className="w-full max-w-6xl mx-auto px-3 py-2.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-white flex items-center gap-1.5 min-w-0">
              <GitBranch className="w-4 h-4 text-[#E8EAED] shrink-0" />
              <span className="truncate">
                {t('edit.emptyBranchTitle', { leg: selectedEmptyBranch.legIndex + 1 })}
              </span>
            </div>
            {minimizeBtn}
          </div>

          {selectedEmptyBranch.pinOwner && selectedEmptyBranch.pinName && (
            <button
              type="button"
              onClick={() =>
                onSelectBoxPin(selectedEmptyBranch.pinOwner!.id, selectedEmptyBranch.pinName!)
              }
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] border border-[#4A5058] text-xs font-semibold text-[#E8EAED] flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <BackChevron className="w-4 h-4 shrink-0 text-[#E8EAED]" />
                <span className="truncate">
                  {t('edit.backToPin', {
                    type: selectedEmptyBranch.pinOwner.type,
                    addr: selectedEmptyBranch.pinOwner.address,
                    pin: getBoxPinLabel(
                      selectedEmptyBranch.pinOwner.type,
                      selectedEmptyBranch.pinName
                    ),
                  })}
                </span>
              </span>
              <span className="text-[10px] font-mono text-[#9AA0A6] shrink-0">
                {t('edit.pinRowBadge')}
              </span>
            </button>
          )}

          <div className="rounded-lg bg-[#2A2E33] border border-[#3A3F45] px-3 py-2.5 space-y-1">
            <p className="text-[11px] text-[#9AA0A6]">{t('edit.emptyBranchHelp')}</p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onOpenInstructionsForPin}
              className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              <span>{t('edit.chooseInstruction')}</span>
            </button>
            <button
              type="button"
              onClick={onDeleteEmptyBranchLeg}
              className="delete-button min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>{t('edit.deleteBranch')}</span>
            </button>
          </div>

          {activeBranchClosingInfo && (
            <BranchClosePicker
              info={activeBranchClosingInfo}
              variant="full"
              deleteLabel={t('edit.deleteWholeBranch')}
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
        pinTabs.push({ id: 'main', label: t('edit.mainTab', { value: el.address || '-' }) });
      }
      if (hasEdgeBit) {
        pinTabs.push({ id: 'edge', label: t('edit.edgeTab', { value: el.edgeBit || 'M1.0' }) });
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
      <div className="w-full shrink-0 bg-[#23272C] border-t border-[#3A3F45] max-h-[50dvh] overflow-y-auto tia-scroll">
        <div className="w-full max-w-6xl mx-auto px-3 py-2.5 space-y-3">
          {/* Header, Delete & pinned Minimize */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white flex items-center gap-2">
                <span className="font-mono text-white">{el.type}</span>
                <span className="text-[#9AA0A6]">·</span>
                <span dir="ltr" className="font-mono text-[#E8EAED] truncate">
                  {summaryOperand}
                </span>
              </div>
              <p className="text-[11px] text-[#9AA0A6] truncate">
                {t('edit.networkSubtitle', {
                  index: selectedNetworkIndex + 1,
                  title: localizeNetworkTitle(selectedNetwork.title, selectedNetworkIndex + 1, lang),
                })}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onDeleteElement}
                className="delete-button min-h-[44px] min-w-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" />
                <span>{t('inst.delete')}</span>
              </button>
              {minimizeBtn}
            </div>
          </div>

          {/* Breadcrumb when editing an element inside any multi-pin box pin row */}
          {pinParentContext && (
            <button
              type="button"
              onClick={() =>
                onSelectBoxPin(pinParentContext.owner.id, pinParentContext.pin)
              }
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] border border-[#4A5058] text-xs font-semibold text-[#E8EAED] flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <BackChevron className="w-4 h-4 shrink-0 text-[#E8EAED]" />
                <span className="truncate">
                  {t('edit.backToPin', {
                    type: pinParentContext.owner.type,
                    addr: pinParentContext.owner.address,
                    pin: getBoxPinLabel(pinParentContext.owner.type, pinParentContext.pin),
                  })}
                </span>
              </span>
              <span className="text-[10px] font-mono text-[#9AA0A6] shrink-0">
                {t('edit.pinRowBadge')}
              </span>
            </button>
          )}

          {/* Generalized Main + Pin Tabs for ALL multi-pin boxes (SR/RS, Timers, Counters) */}
          {isMultiPinBox && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-[#1F2328] p-1 rounded-lg border border-[#3A3F45]">
              <button
                type="button"
                onClick={() => onSelectBoxPin(el.id, null)}
                className={`flex-1 min-h-[44px] px-2.5 rounded-md font-mono text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                  !showingBoxPinTab
                    ? 'bg-[#3A3F45] text-white border-[#E8EAED]/60'
                    : 'bg-transparent text-[#9AA0A6] hover:text-[#E8EAED] border-transparent'
                }`}
              >
                {t('edit.mainTab', { value: el.address })}
              </button>
              {boxPinSpecs.map((spec) => {
                const count = collectFlatElements(el[spec.field] ?? []).length;
                const isActive = activeBoxPin === spec.key;
                return (
                  <button
                    key={spec.key}
                    type="button"
                    onClick={() => onSelectBoxPin(el.id, spec.key)}
                    className={`flex-1 min-h-[44px] px-2.5 rounded-md font-mono text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                      isActive
                        ? 'bg-[#3A3F45] text-white border-[#E8EAED]/60'
                        : 'bg-transparent text-[#9AA0A6] hover:text-[#E8EAED] border-transparent'
                    }`}
                  >
                    {t('edit.pinTab', { label: spec.label, count })}
                  </button>
                );
              })}
            </div>
          )}

          {/* Generalized Multi-Pin Box Active Pin Row Builder Panel */}
          {showingBoxPinTab && activePinSpec && (
            <div className="space-y-2.5">
              <div className="rounded-lg bg-[#2A2E33] border border-[#3A3F45] px-3 py-2 space-y-1">
                <div className="text-xs font-semibold text-white">
                  {t('edit.pinRowHeader', {
                    label: activePinSpec.label,
                    desc: translatePinDesc(activePinSpec.desc, lang),
                  })}
                </div>
                <p
                  dir={activePinRow.length === 0 ? undefined : 'ltr'}
                  className="text-[11px] font-mono text-[#E8EAED] break-words"
                >
                  {summarizePinExpression(activePinRow, t('edit.emptyPinExpr'))}
                </p>
                <p className="text-[11px] text-[#9AA0A6]">{t('edit.pinInsertHelp')}</p>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => onInsertIntoPin('NO')}
                  className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] font-mono text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>NO</span>
                </button>
                <button
                  type="button"
                  onClick={() => onInsertIntoPin('NC')}
                  className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] font-mono text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>NC</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenBranchF8}
                  className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <GitBranch className="w-4 h-4" />
                  <span>{t('edit.f8OrBranch')}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenInstructionsForPin}
                  className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Layers className="w-4 h-4" />
                  <span>{t('edit.allInstructions')}</span>
                </button>
                {activePinRow.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onClearBoxPin(el.id, activePinSpec.key)}
                    className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('edit.clearPin')}</span>
                  </button>
                )}
              </div>

              {activePinFlatElements.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-[#9AA0A6]">
                    {t('edit.pinElementsHint', { label: activePinSpec.label })}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {activePinFlatElements.map((child) => {
                      const itemLabel = `${child.type} ${child.address || ''}`.trim();
                      return (
                        <div
                          key={child.id}
                          className="inline-flex items-stretch rounded-lg overflow-hidden border border-[#4A5058] bg-[#3A3F45]"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectChildInPin(child.id, el.id, activePinSpec.key)}
                            dir="ltr"
                            className="min-h-[44px] px-3 hover:bg-[#464C54] font-mono text-xs font-semibold text-[#E8EAED] cursor-pointer"
                          >
                            {child.type} {child.address || child.in1 || child.edgeBit || ''}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteChildInPin(child.id, el.id, activePinSpec.key)}
                            title={t('edit.deleteItemAria', { label: itemLabel })}
                            aria-label={t('edit.deleteItemAria', { label: itemLabel })}
                            className="delete-button min-h-[44px] min-w-[44px] px-2 bg-[#EF4444] hover:opacity-90 text-white border-s border-[#EF4444] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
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
                className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <GitBranch className="w-4 h-4" />
                <span>{t('edit.f8Branch')}</span>
              </button>

              {parentBranchId && (
                <button
                  type="button"
                  onClick={() => onAddParallelLeg(parentBranchId)}
                  className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('edit.addLeg')}</span>
                </button>
              )}

              {parentBranchId && (
                <button
                  type="button"
                  onClick={onExtendBranchF9}
                  className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <GitMerge className="w-4 h-4" />
                  <span>{t('edit.f9Extend')}</span>
                </button>
              )}

              <div dir="ltr" className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onMoveElement('left')}
                  aria-label={t('edit.moveLeftAria')}
                  className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onMoveElement('right')}
                  aria-label={t('edit.moveRightAria')}
                  className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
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
              <label className="text-[11px] font-medium text-[#9AA0A6]">
                {t('edit.instructionType')}
              </label>
              <div dir="ltr" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {typeChoices.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    onClick={() => handleTypeSwitch(choice)}
                    className={`min-h-[44px] min-w-[54px] px-2.5 rounded-lg font-mono text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      el.type === choice
                        ? 'bg-[#3A3F45] text-white border-[#E8EAED]'
                        : 'bg-[#2A2E33] text-[#9AA0A6] border-[#3A3F45] hover:bg-[#3A3F45] hover:text-[#E8EAED]'
                    }`}
                  >
                    {choice}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* JUMP / LABEL Editor */}
          {isJumpOrLabel && (
            <div className="space-y-2">
              <div>
                <label className="block text-[11px] text-[#9AA0A6] mb-1">
                  {el.type === 'LBL' ? t('edit.targetLabelName') : t('edit.jumpDestLabel')}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={el.address}
                  onChange={(e) => onUpdateElement({ address: normalizeAddress(e.target.value) })}
                  placeholder="LBL1"
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#1F2328] border border-[#3A3F45] text-white placeholder:text-[#9AA0A6] font-mono text-sm font-semibold focus:outline-none focus:border-[#E8EAED]"
                />
              </div>
              <div dir="ltr" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {LABEL_QUICK.map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => onUpdateElement({ address: lbl })}
                    className={`min-h-[44px] px-3 rounded-lg font-mono text-xs font-semibold border shrink-0 cursor-pointer ${
                      el.address === lbl
                        ? 'bg-[#3A3F45] text-white border-[#E8EAED]'
                        : 'bg-[#2A2E33] hover:bg-[#3A3F45] text-[#E8EAED] border-[#3A3F45]'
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
                  <label className="block text-[11px] text-[#9AA0A6] mb-1">
                    {isConvert || isMove ? 'IN' : 'IN1'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={el.in1 ?? 'MW0'}
                    onFocus={() => setWordField('in1')}
                    onChange={(e) => onUpdateElement({ in1: normalizeAddress(e.target.value) })}
                    className={`w-full min-h-[44px] px-3 rounded-lg bg-[#1F2328] border font-mono text-sm font-semibold focus:outline-none ${
                      wordField === 'in1'
                        ? 'border-[#E8EAED] text-white'
                        : 'border-[#3A3F45] text-[#E8EAED]'
                    }`}
                  />
                </div>

                {(isCompare || isBinaryMath) && (
                  <div>
                    <label className="block text-[11px] text-[#9AA0A6] mb-1">IN2</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={el.in2 ?? '1'}
                      onFocus={() => setWordField('in2')}
                      onChange={(e) => onUpdateElement({ in2: normalizeAddress(e.target.value) })}
                      className={`w-full min-h-[44px] px-3 rounded-lg bg-[#1F2328] border font-mono text-sm font-semibold focus:outline-none ${
                        wordField === 'in2'
                          ? 'border-[#E8EAED] text-white'
                          : 'border-[#3A3F45] text-[#E8EAED]'
                      }`}
                    />
                  </div>
                )}

                {!isCompare && (
                  <div>
                    <label className="block text-[11px] text-[#9AA0A6] mb-1">OUT (MW)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={el.out ?? 'MW2'}
                      onFocus={() => setWordField('out')}
                      onChange={(e) => onUpdateElement({ out: normalizeAddress(e.target.value) })}
                      className={`w-full min-h-[44px] px-3 rounded-lg bg-[#1F2328] border font-mono text-sm font-semibold focus:outline-none ${
                        wordField === 'out'
                          ? 'border-[#E8EAED] text-white'
                          : 'border-[#3A3F45] text-[#E8EAED]'
                      }`}
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-[#9AA0A6]">
                  {t('edit.quickPickFor', { field: wordField.toUpperCase() })}
                </span>
                <div dir="ltr" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(wordField === 'out' ? WORD_QUICK_OUT : WORD_QUICK_IN).map((tok) => (
                    <button
                      key={tok}
                      type="button"
                      onClick={() => onUpdateElement({ [wordField]: tok })}
                      className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] font-mono text-xs font-semibold shrink-0 cursor-pointer"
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
                      ? 'bg-[#3A3F45] text-white border-[#E8EAED]'
                      : 'bg-[#2A2E33] hover:bg-[#3A3F45] text-[#9AA0A6] border-[#3A3F45]'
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
                  <label className="block text-[11px] text-[#9AA0A6] mb-1">
                    {effectivePinTarget === 'edge'
                      ? t('edit.edgeMemoryBit')
                      : t('edit.operandAddress')}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={activeAddressTarget}
                    onChange={(e) => applyPickedAddress(e.target.value)}
                    placeholder={isTimer ? 'T0' : isCounter ? 'C0' : 'I0.0'}
                    className="w-full min-h-[44px] px-3 rounded-lg bg-[#1F2328] border border-[#3A3F45] text-white placeholder:text-[#9AA0A6] font-mono text-sm font-semibold focus:outline-none focus:border-[#E8EAED]"
                  />
                </div>
                {effectivePinTarget !== 'edge' && (
                  <div>
                    <label className="block text-[11px] text-[#9AA0A6] mb-1">
                      {t('edit.symbolLabel', { addr: activeAddressTarget || '-' })}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={symbols[activeAddressTarget] || ''}
                      onChange={(e) =>
                        activeAddressTarget &&
                        onUpdateSymbol(activeAddressTarget, e.target.value.toUpperCase())
                      }
                      placeholder={t('edit.symbolPlaceholder')}
                      className="w-full min-h-[44px] px-3 rounded-lg bg-[#1F2328] border border-[#3A3F45] text-white placeholder:text-[#9AA0A6] font-mono text-xs focus:outline-none focus:border-[#E8EAED]"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div
                  dir="ltr"
                  className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar"
                >
                  <div className="flex items-center gap-1 shrink-0">
                    {(['I', 'Q', 'M', 'T', 'C'] as const).map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setAddrBank(b)}
                        className={`min-h-[40px] min-w-[40px] rounded-md font-mono text-xs font-bold border cursor-pointer ${
                          addrBank === b
                            ? 'bg-[#3A3F45] text-white border-[#E8EAED]'
                            : 'bg-[#2A2E33] hover:bg-[#3A3F45] text-[#9AA0A6] border-[#3A3F45]'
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
                          ? 'bg-[#3A3F45] text-white border-[#E8EAED]'
                          : 'bg-[#2A2E33] hover:bg-[#3A3F45] text-[#9AA0A6] border-[#3A3F45]'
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
                            ? 'bg-[#3A3F45] text-white border-[#E8EAED]'
                            : 'bg-[#2A2E33] hover:bg-[#3A3F45] text-[#9AA0A6] border-[#3A3F45]'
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

                <div dir="ltr" className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                  {quickAddresses.map((addr) => (
                    <button
                      key={addr}
                      type="button"
                      onClick={() => applyPickedAddress(addr)}
                      className={`min-h-[44px] rounded-lg font-mono text-xs font-semibold border transition-colors cursor-pointer tabular-nums ${
                        activeAddressTarget === addr
                          ? 'bg-[#3A3F45] text-white border-[#E8EAED]'
                          : 'bg-[#2A2E33] hover:bg-[#3A3F45] text-[#E8EAED] border-[#3A3F45]'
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
                <label className="text-[11px] text-[#9AA0A6]">
                  {t('edit.timerValueLabel')}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={el.tv ?? getTimerTV(el)}
                  onChange={(e) => {
                    const tv = normalizeAddress(e.target.value);
                    onUpdateElement({ tv, presetMs: parseS5T(tv, el.presetMs ?? 3000) });
                  }}
                  placeholder="S5T#3S"
                  className="w-32 min-h-[38px] px-2.5 rounded-lg bg-[#1F2328] border border-[#3A3F45] text-white placeholder:text-[#9AA0A6] font-mono text-xs font-bold focus:outline-none focus:border-[#E8EAED]"
                />
              </div>
              <div dir="ltr" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {TIMER_TV_PRESETS.map((tvStr) => (
                  <button
                    key={tvStr}
                    type="button"
                    onClick={() =>
                      onUpdateElement({ tv: tvStr, presetMs: parseS5T(tvStr, 3000) })
                    }
                    className={`min-h-[44px] px-3 rounded-lg font-mono text-xs font-semibold border shrink-0 cursor-pointer ${
                      getTimerTV(el) === tvStr
                        ? 'bg-[#3A3F45] text-white border-[#E8EAED]'
                        : 'bg-[#2A2E33] hover:bg-[#3A3F45] text-[#E8EAED] border-[#3A3F45]'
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
            <div className="flex items-center justify-between gap-3 bg-[#2A2E33] px-3 py-2 rounded-lg border border-[#3A3F45]">
              <span className="text-xs font-medium text-[#E8EAED]">
                {t('edit.counterPresetLabel')}
              </span>
              <div dir="ltr" className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateElement({ presetValue: Math.max(0, (el.presetValue ?? 5) - 1) })
                  }
                  className="min-h-[44px] min-w-[44px] rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] font-bold text-base cursor-pointer"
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
                  className="w-16 min-h-[44px] rounded-lg bg-[#1F2328] border border-[#3A3F45] font-mono text-sm font-bold text-white text-center tabular-nums focus:outline-none focus:border-[#E8EAED]"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateElement({ presetValue: Math.min(999, (el.presetValue ?? 5) + 1) })
                  }
                  className="min-h-[44px] min-w-[44px] rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] font-bold text-base cursor-pointer"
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
    <div className="w-full shrink-0 bg-[#23272C] border-t border-[#3A3F45] max-h-[44dvh] overflow-y-auto tia-scroll">
      <div className="w-full max-w-6xl mx-auto px-3 py-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-white font-mono">
              {t('edit.networkPropertiesTitle', { index: selectedNetworkIndex + 1 })}
            </div>
            <p className="text-[11px] text-[#9AA0A6]">{t('edit.networkPropertiesHint')}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onMoveNetwork('up')}
              disabled={selectedNetworkIndex === 0}
              aria-label={t('edit.moveNetworkUpAria')}
              className="min-h-[44px] min-w-[44px] rounded-lg bg-[#3A3F45] hover:bg-[#464C54] disabled:opacity-40 text-[#E8EAED] border border-[#4A5058] flex items-center justify-center cursor-pointer"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onMoveNetwork('down')}
              disabled={selectedNetworkIndex >= totalNetworks - 1}
              aria-label={t('edit.moveNetworkDownAria')}
              className="min-h-[44px] min-w-[44px] rounded-lg bg-[#3A3F45] hover:bg-[#464C54] disabled:opacity-40 text-[#E8EAED] border border-[#4A5058] flex items-center justify-center cursor-pointer"
            >
              <ArrowDown className="w-4 h-4" />
            </button>
            {minimizeBtn}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-[#9AA0A6] mb-1">
              {t('edit.networkTitleLabel')}
            </label>
            <input
              type="text"
              value={
                selectedNetwork.title
                  ? localizeNetworkTitle(selectedNetwork.title, selectedNetworkIndex + 1, lang)
                  : ''
              }
              onChange={(e) => onUpdateNetwork({ title: e.target.value })}
              placeholder={t('ladder.defaultNetTitle', { index: selectedNetworkIndex + 1 })}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#1F2328] border border-[#3A3F45] text-white text-xs font-medium focus:outline-none focus:border-[#E8EAED]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#9AA0A6] mb-1">
              {t('edit.commentLabel')}
            </label>
            <input
              type="text"
              value={selectedNetwork.comment}
              onChange={(e) => onUpdateNetwork({ comment: e.target.value })}
              placeholder={t('edit.commentPlaceholder')}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[#1F2328] border border-[#3A3F45] text-[#E8EAED] placeholder:text-[#9AA0A6] text-xs focus:outline-none focus:border-[#E8EAED]"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClearNetwork}
            className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold cursor-pointer"
          >
            {t('edit.clearRung')}
          </button>
          <button
            type="button"
            onClick={onDeleteNetwork}
            disabled={totalNetworks <= 1}
            className="delete-button flex-1 min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 disabled:opacity-45 text-white border border-[#EF4444] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>{t('edit.deleteNetwork')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
