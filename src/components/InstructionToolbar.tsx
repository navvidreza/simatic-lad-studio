import React, { useState } from 'react';
import { ElementType, InstructionCategory } from '../types/plc';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import { TranslationKey } from '../i18n/translations';

export type ToolbarAction =
  | { kind: 'ELEMENT'; type: ElementType }
  | { kind: 'F8_BRANCH' }
  | { kind: 'F9_CLOSE' };

interface InstructionItem {
  id: string;
  label: string;
  category: InstructionCategory;
  action: ToolbarAction;
  accent?: boolean;
  svg: React.ReactNode;
}

const boxSvg = (text: string) => (
  <svg width="38" height="18" viewBox="0 0 38 18">
    <rect x="2" y="1" width="34" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="1.7" />
    <text
      x="19"
      y="12"
      textAnchor="middle"
      fill="currentColor"
      fontSize={text.length >= 6 ? '6.4' : text.length === 5 ? '7.2' : text.length === 4 ? '8' : '9'}
      fontFamily="JetBrains Mono, monospace"
      fontWeight="700"
    >
      {text}
    </text>
  </svg>
);

const coilSvg = (text: string, slash = false) => (
  <svg width="36" height="18" viewBox="0 0 36 18">
    <line x1="0" y1="9" x2="9" y2="9" stroke="currentColor" strokeWidth="1.8" />
    <path d="M 12 2 A 8 8 0 0 0 12 16" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M 24 2 A 8 8 0 0 1 24 16" fill="none" stroke="currentColor" strokeWidth="2" />
    <line x1="27" y1="9" x2="36" y2="9" stroke="currentColor" strokeWidth="1.8" />
    {slash && <line x1="14" y1="14" x2="22" y2="4" stroke="currentColor" strokeWidth="1.9" />}
    {text && (
      <text
        x="18"
        y="12"
        textAnchor="middle"
        fill="currentColor"
        fontSize={text.length >= 4 ? '6.3' : text.length === 3 ? '7.3' : text.length === 2 ? '8.5' : '9.5'}
        fontFamily="JetBrains Mono, monospace"
        fontWeight="700"
      >
        {text}
      </text>
    )}
  </svg>
);

const contactSvg = (text: string, slash = false) => (
  <svg width="36" height="18" viewBox="0 0 36 18">
    <line x1="0" y1="9" x2="10" y2="9" stroke="currentColor" strokeWidth="1.8" />
    <line x1="10" y1="2" x2="10" y2="16" stroke="currentColor" strokeWidth="2.1" />
    <line x1="26" y1="2" x2="26" y2="16" stroke="currentColor" strokeWidth="2.1" />
    <line x1="26" y1="9" x2="36" y2="9" stroke="currentColor" strokeWidth="1.8" />
    {slash && <line x1="13" y1="15" x2="23" y2="3" stroke="currentColor" strokeWidth="2" />}
    {text && (
      <text
        x="18"
        y="12"
        textAnchor="middle"
        fill="currentColor"
        fontSize={text.length >= 3 ? '7.3' : '9.5'}
        fontFamily="JetBrains Mono, monospace"
        fontWeight="700"
      >
        {text}
      </text>
    )}
  </svg>
);

// 'analog' uses an inline bilingual label until the coordinator adds an
// 'inst.cat.analog' translation key (then it can switch to labelKey).
const CATEGORIES: {
  id: InstructionCategory;
  labelKey?: TranslationKey;
  label?: { fa: string; en: string };
}[] = [
  { id: 'bit', labelKey: 'inst.cat.bit' },
  { id: 'timers', labelKey: 'inst.cat.timers' },
  { id: 'counters', labelKey: 'inst.cat.counters' },
  { id: 'compare', labelKey: 'inst.cat.compare' },
  { id: 'math', labelKey: 'inst.cat.math' },
  { id: 'analog', label: { fa: 'آنالوگ', en: 'Analog' } },
  { id: 'move_jump', labelKey: 'inst.cat.move_jump' },
];

const INSTRUCTIONS: InstructionItem[] = [
  // ================= BIT LOGIC (19 items) =================
  { id: 'NO', label: 'NO', category: 'bit', action: { kind: 'ELEMENT', type: 'NO' }, svg: contactSvg('') },
  { id: 'NC', label: 'NC', category: 'bit', action: { kind: 'ELEMENT', type: 'NC' }, svg: contactSvg('', true) },
  { id: 'COIL', label: 'Coil', category: 'bit', action: { kind: 'ELEMENT', type: 'COIL' }, svg: coilSvg('') },
  {
    id: 'F8_BRANCH',
    label: 'F8 Branch',
    category: 'bit',
    action: { kind: 'F8_BRANCH' },
    accent: true,
    svg: (
      <svg width="36" height="18" viewBox="0 0 36 18">
        <line x1="2" y1="5" x2="34" y2="5" stroke="currentColor" strokeWidth="2" />
        <line x1="9" y1="5" x2="9" y2="14" stroke="currentColor" strokeWidth="2" />
        <line x1="9" y1="14" x2="27" y2="14" stroke="currentColor" strokeWidth="2" />
        <line x1="27" y1="5" x2="27" y2="14" stroke="currentColor" strokeWidth="2" />
      </svg>
    ),
  },
  {
    id: 'F9_CLOSE',
    label: 'F9 Extend',
    category: 'bit',
    action: { kind: 'F9_CLOSE' },
    accent: true,
    svg: (
      <svg width="36" height="18" viewBox="0 0 36 18">
        <line x1="2" y1="14" x2="21" y2="14" stroke="currentColor" strokeWidth="2" />
        <line x1="21" y1="14" x2="21" y2="4" stroke="currentColor" strokeWidth="2" />
        <polyline points="16,8 21,3 26,8" fill="none" stroke="currentColor" strokeWidth="2" />
        <line x1="26" y1="4" x2="34" y2="4" stroke="currentColor" strokeWidth="2" />
      </svg>
    ),
  },
  { id: 'SR', label: 'SR', category: 'bit', action: { kind: 'ELEMENT', type: 'SR' }, svg: boxSvg('SR') },
  { id: 'RS', label: 'RS', category: 'bit', action: { kind: 'ELEMENT', type: 'RS' }, svg: boxSvg('RS') },
  { id: 'SET', label: 'Set (S)', category: 'bit', action: { kind: 'ELEMENT', type: 'SET' }, svg: coilSvg('S') },
  { id: 'RESET', label: 'Reset (R)', category: 'bit', action: { kind: 'ELEMENT', type: 'RESET' }, svg: coilSvg('R') },
  { id: 'MID', label: 'Mid (#)', category: 'bit', action: { kind: 'ELEMENT', type: 'MID' }, svg: coilSvg('#') },
  { id: 'POS_COIL', label: 'Pos (P)', category: 'bit', action: { kind: 'ELEMENT', type: 'POS_COIL' }, svg: coilSvg('P') },
  { id: 'NEG_COIL', label: 'Neg (N)', category: 'bit', action: { kind: 'ELEMENT', type: 'NEG_COIL' }, svg: coilSvg('N') },
  { id: 'POS_BOX', label: 'POS Box', category: 'bit', action: { kind: 'ELEMENT', type: 'POS_BOX' }, svg: boxSvg('POS') },
  { id: 'NEG_BOX', label: 'NEG Box', category: 'bit', action: { kind: 'ELEMENT', type: 'NEG_BOX' }, svg: boxSvg('NEG') },
  { id: 'SAVE', label: 'SAVE', category: 'bit', action: { kind: 'ELEMENT', type: 'SAVE' }, svg: coilSvg('SAVE') },
  { id: 'NOT', label: 'NOT', category: 'bit', action: { kind: 'ELEMENT', type: 'NOT' }, svg: contactSvg('NOT') },
  { id: 'NCOIL', label: 'Neg Coil', category: 'bit', action: { kind: 'ELEMENT', type: 'NCOIL' }, svg: coilSvg('', true) },
  { id: 'P', label: '|P| Edge', category: 'bit', action: { kind: 'ELEMENT', type: 'P' }, svg: contactSvg('P') },
  { id: 'N', label: '|N| Edge', category: 'bit', action: { kind: 'ELEMENT', type: 'N' }, svg: contactSvg('N') },

  // ================= TIMERS (13 items: 10 S5 + 3 IEC) =================
  { id: 'S_ODT', label: 'S_ODT', category: 'timers', action: { kind: 'ELEMENT', type: 'S_ODT' }, svg: boxSvg('S_ODT') },
  { id: 'S_OFFDT', label: 'S_OFFDT', category: 'timers', action: { kind: 'ELEMENT', type: 'S_OFFDT' }, svg: boxSvg('OFFDT') },
  { id: 'S_PULSE', label: 'S_PULSE', category: 'timers', action: { kind: 'ELEMENT', type: 'S_PULSE' }, svg: boxSvg('PULSE') },
  { id: 'S_PEXT', label: 'S_PEXT', category: 'timers', action: { kind: 'ELEMENT', type: 'S_PEXT' }, svg: boxSvg('PEXT') },
  { id: 'S_ODTS', label: 'S_ODTS', category: 'timers', action: { kind: 'ELEMENT', type: 'S_ODTS' }, svg: boxSvg('ODTS') },
  { id: 'SD_COIL', label: '(SD)', category: 'timers', action: { kind: 'ELEMENT', type: 'SD_COIL' }, svg: coilSvg('SD') },
  { id: 'SF_COIL', label: '(SF)', category: 'timers', action: { kind: 'ELEMENT', type: 'SF_COIL' }, svg: coilSvg('SF') },
  { id: 'SP_COIL', label: '(SP)', category: 'timers', action: { kind: 'ELEMENT', type: 'SP_COIL' }, svg: coilSvg('SP') },
  { id: 'SE_COIL', label: '(SE)', category: 'timers', action: { kind: 'ELEMENT', type: 'SE_COIL' }, svg: coilSvg('SE') },
  { id: 'SS_COIL', label: '(SS)', category: 'timers', action: { kind: 'ELEMENT', type: 'SS_COIL' }, svg: coilSvg('SS') },
  { id: 'TON', label: 'TON', category: 'timers', action: { kind: 'ELEMENT', type: 'TON' }, svg: boxSvg('TON') },
  { id: 'TOF', label: 'TOF', category: 'timers', action: { kind: 'ELEMENT', type: 'TOF' }, svg: boxSvg('TOF') },
  { id: 'TP', label: 'TP', category: 'timers', action: { kind: 'ELEMENT', type: 'TP' }, svg: boxSvg('TP') },

  // ================= COUNTERS (8 items: 6 S5 + 2 IEC) =================
  { id: 'S_CU', label: 'S_CU', category: 'counters', action: { kind: 'ELEMENT', type: 'S_CU' }, svg: boxSvg('S_CU') },
  { id: 'S_CD', label: 'S_CD', category: 'counters', action: { kind: 'ELEMENT', type: 'S_CD' }, svg: boxSvg('S_CD') },
  { id: 'S_CUD', label: 'S_CUD', category: 'counters', action: { kind: 'ELEMENT', type: 'S_CUD' }, svg: boxSvg('S_CUD') },
  { id: 'SC_COIL', label: '(SC)', category: 'counters', action: { kind: 'ELEMENT', type: 'SC_COIL' }, svg: coilSvg('SC') },
  { id: 'CU_COIL', label: '(CU)', category: 'counters', action: { kind: 'ELEMENT', type: 'CU_COIL' }, svg: coilSvg('CU') },
  { id: 'CD_COIL', label: '(CD)', category: 'counters', action: { kind: 'ELEMENT', type: 'CD_COIL' }, svg: coilSvg('CD') },
  { id: 'CTU', label: 'CTU', category: 'counters', action: { kind: 'ELEMENT', type: 'CTU' }, svg: boxSvg('CTU') },
  { id: 'CTD', label: 'CTD', category: 'counters', action: { kind: 'ELEMENT', type: 'CTD' }, svg: boxSvg('CTD') },

  // ================= COMPARE (6 items) =================
  { id: 'CMP_EQ', label: '==I', category: 'compare', action: { kind: 'ELEMENT', type: 'CMP_EQ' }, svg: boxSvg('==I') },
  { id: 'CMP_NE', label: '<>I', category: 'compare', action: { kind: 'ELEMENT', type: 'CMP_NE' }, svg: boxSvg('<>I') },
  { id: 'CMP_GT', label: '>I', category: 'compare', action: { kind: 'ELEMENT', type: 'CMP_GT' }, svg: boxSvg('>I') },
  { id: 'CMP_LT', label: '<I', category: 'compare', action: { kind: 'ELEMENT', type: 'CMP_LT' }, svg: boxSvg('<I') },
  { id: 'CMP_GE', label: '>=I', category: 'compare', action: { kind: 'ELEMENT', type: 'CMP_GE' }, svg: boxSvg('>=I') },
  { id: 'CMP_LE', label: '<=I', category: 'compare', action: { kind: 'ELEMENT', type: 'CMP_LE' }, svg: boxSvg('<=I') },

  // ================= MATH & CONVERT (12 items) =================
  { id: 'ADD_I', label: 'ADD_I', category: 'math', action: { kind: 'ELEMENT', type: 'ADD_I' }, svg: boxSvg('ADD_I') },
  { id: 'SUB_I', label: 'SUB_I', category: 'math', action: { kind: 'ELEMENT', type: 'SUB_I' }, svg: boxSvg('SUB_I') },
  { id: 'MUL_I', label: 'MUL_I', category: 'math', action: { kind: 'ELEMENT', type: 'MUL_I' }, svg: boxSvg('MUL_I') },
  { id: 'DIV_I', label: 'DIV_I', category: 'math', action: { kind: 'ELEMENT', type: 'DIV_I' }, svg: boxSvg('DIV_I') },
  { id: 'ADD_R', label: 'ADD_R', category: 'math', action: { kind: 'ELEMENT', type: 'ADD_R' }, svg: boxSvg('ADD_R') },
  { id: 'SUB_R', label: 'SUB_R', category: 'math', action: { kind: 'ELEMENT', type: 'SUB_R' }, svg: boxSvg('SUB_R') },
  { id: 'MUL_R', label: 'MUL_R', category: 'math', action: { kind: 'ELEMENT', type: 'MUL_R' }, svg: boxSvg('MUL_R') },
  { id: 'DIV_R', label: 'DIV_R', category: 'math', action: { kind: 'ELEMENT', type: 'DIV_R' }, svg: boxSvg('DIV_R') },
  { id: 'INV_I', label: 'INV_I', category: 'math', action: { kind: 'ELEMENT', type: 'INV_I' }, svg: boxSvg('INV_I') },
  { id: 'NEG_I', label: 'NEG_I', category: 'math', action: { kind: 'ELEMENT', type: 'NEG_I' }, svg: boxSvg('NEG_I') },
  { id: 'BCD_I', label: 'BCD_I', category: 'math', action: { kind: 'ELEMENT', type: 'BCD_I' }, svg: boxSvg('BCD_I') },
  { id: 'I_BCD', label: 'I_BCD', category: 'math', action: { kind: 'ELEMENT', type: 'I_BCD' }, svg: boxSvg('I_BCD') },

  // ================= ANALOG FBs (9 items) =================
  { id: 'SCALE', label: 'SCALE', category: 'analog', action: { kind: 'ELEMENT', type: 'SCALE' }, svg: boxSvg('SCALE') },
  { id: 'UNSCALE', label: 'UNSCALE', category: 'analog', action: { kind: 'ELEMENT', type: 'UNSCALE' }, svg: boxSvg('UNSCAL') },
  { id: 'LIMIT', label: 'LIMIT', category: 'analog', action: { kind: 'ELEMENT', type: 'LIMIT' }, svg: boxSvg('LIMIT') },
  { id: 'FILTER', label: 'FILTER', category: 'analog', action: { kind: 'ELEMENT', type: 'FILTER' }, svg: boxSvg('FILTER') },
  { id: 'RAMP', label: 'RAMP', category: 'analog', action: { kind: 'ELEMENT', type: 'RAMP' }, svg: boxSvg('RAMP') },
  { id: 'HYSTERESIS', label: 'HYST', category: 'analog', action: { kind: 'ELEMENT', type: 'HYSTERESIS' }, svg: boxSvg('HYST') },
  { id: 'PID', label: 'PID', category: 'analog', action: { kind: 'ELEMENT', type: 'PID' }, svg: boxSvg('PID') },
  { id: 'AVG', label: 'AVG', category: 'analog', action: { kind: 'ELEMENT', type: 'AVG' }, svg: boxSvg('AVG') },
  { id: 'TOTALIZER', label: 'TOTAL', category: 'analog', action: { kind: 'ELEMENT', type: 'TOTALIZER' }, svg: boxSvg('TOTAL') },

  // ================= MOVE, WORD LOGIC & JUMP (9 items) =================
  { id: 'MOVE', label: 'MOVE', category: 'move_jump', action: { kind: 'ELEMENT', type: 'MOVE' }, svg: boxSvg('MOVE') },
  { id: 'WAND_W', label: 'WAND_W', category: 'move_jump', action: { kind: 'ELEMENT', type: 'WAND_W' }, svg: boxSvg('WAND') },
  { id: 'WOR_W', label: 'WOR_W', category: 'move_jump', action: { kind: 'ELEMENT', type: 'WOR_W' }, svg: boxSvg('WOR') },
  { id: 'WXOR_W', label: 'WXOR_W', category: 'move_jump', action: { kind: 'ELEMENT', type: 'WXOR_W' }, svg: boxSvg('WXOR') },
  { id: 'SHL_W', label: 'SHL_W', category: 'move_jump', action: { kind: 'ELEMENT', type: 'SHL_W' }, svg: boxSvg('SHL_W') },
  { id: 'SHR_W', label: 'SHR_W', category: 'move_jump', action: { kind: 'ELEMENT', type: 'SHR_W' }, svg: boxSvg('SHR_W') },
  { id: 'JMP', label: '(JMP)', category: 'move_jump', action: { kind: 'ELEMENT', type: 'JMP' }, svg: coilSvg('JMP') },
  { id: 'JMPN', label: '(JMPN)', category: 'move_jump', action: { kind: 'ELEMENT', type: 'JMPN' }, svg: coilSvg('JMPN') },
  { id: 'LBL', label: 'LBL', category: 'move_jump', action: { kind: 'ELEMENT', type: 'LBL' }, svg: contactSvg('LBL') },
];

interface InstructionToolbarProps {
  onTrigger: (action: ToolbarAction) => void;
  selectedLabel: string;
  f9Applicable?: boolean;
  deleteLabel?: string;
  onDeleteSelected?: () => void;
  isMinimized?: boolean;
  onToggleMinimize?: () => void;
}

export const InstructionToolbar: React.FC<InstructionToolbarProps> = ({
  onTrigger,
  selectedLabel,
  f9Applicable = false,
  deleteLabel,
  onDeleteSelected,
  isMinimized = false,
  onToggleMinimize,
}) => {
  const { t, lang } = useI18n();
  const [activeCategory, setActiveCategory] = useState<InstructionCategory>('bit');
  const visibleItems = INSTRUCTIONS.filter((i) => i.category === activeCategory);

  if (isMinimized) {
    return (
      <div className="w-full shrink-0 bg-[#19212C] border-t border-[#2B3644] select-none">
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-expanded={false}
          aria-label={t('inst.expandAria')}
          className="w-full max-w-6xl mx-auto min-h-[44px] px-3 flex items-center justify-between gap-2 text-xs hover:bg-[#2B3644]/60 active:bg-[#2B3644] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-white whitespace-nowrap">
              {t('inst.panelTitle')}
            </span>
            <span className="text-[11px] font-mono text-[#A7B0BC] truncate">
              {selectedLabel}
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

  return (
    <div className="w-full shrink-0 bg-[#19212C] border-t border-[#2B3644] select-none">
      <div className="w-full max-w-6xl mx-auto">
        {/* Category selector strip + Delete (if active) + pinned top-end Minimize (>=44px) */}
        <div className="px-2.5 pt-1.5 pb-1 flex items-center gap-1.5">
          <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {CATEGORIES.map((cat) => {
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`min-h-[44px] px-3 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#2B3644] text-white border-[#E8EAED]'
                      : 'bg-[#1E2733] text-[#A7B0BC] border-[#2B3644] hover:text-[#E8EAED]'
                  }`}
                >
                  {cat.labelKey ? t(cat.labelKey) : cat.label?.[lang === 'fa' ? 'fa' : 'en']}
                </button>
              );
            })}
          </div>

          {onDeleteSelected && (
            <button
              type="button"
              onClick={onDeleteSelected}
              className="delete-button min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>{deleteLabel || t('inst.delete')}</span>
            </button>
          )}

          {onToggleMinimize && (
            <button
              type="button"
              onClick={onToggleMinimize}
              aria-expanded={true}
              aria-label={t('inst.minimizeAria')}
              className="shrink-0 min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ChevronDown className="w-4 h-4 text-[#E8EAED] shrink-0" />
              <span>{t('inst.minimize')}</span>
            </button>
          )}
        </div>

        <div className="px-3 pb-1 flex items-center justify-between text-[10px] text-[#A7B0BC]">
          <span className="truncate">
            {t('inst.insertInto')}{' '}
            <span className="font-mono text-[#E8EAED]">{selectedLabel}</span>
          </span>
          <span className="text-[#A7B0BC] whitespace-nowrap shrink-0 ms-2">
            {t('inst.itemsScroll', { count: visibleItems.length })}
          </span>
        </div>

        {/* Horizontally scrolling SIMATIC instruction strip with >=44px touch targets (LTR schematic symbols) */}
        <div
          dir="ltr"
          className="flex items-center gap-1.5 px-2.5 pb-2 overflow-x-auto tia-scroll flex-nowrap"
        >
          {visibleItems.map((item) => {
            const disabled = item.id === 'F9_CLOSE' && !f9Applicable;
            return (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              title={item.id === 'F9_CLOSE' ? t('inst.f9Hint') : undefined}
              aria-label={item.id === 'F9_CLOSE' ? t('inst.f9Hint') : undefined}
              onClick={() => onTrigger(item.action)}
              className={`min-h-[54px] min-w-[68px] px-2 py-1.5 rounded-lg border flex flex-col items-center justify-center gap-1 shrink-0 transition-colors whitespace-nowrap ${
                disabled
                  ? 'bg-[#1E2733] border-[#2B3644] text-[#7E8B9C] opacity-45 cursor-not-allowed'
                  : `active:scale-[0.96] cursor-pointer ${
                      item.accent
                        ? 'bg-[#2B3644] hover:bg-[#364455] border-[#4A5A6D] text-white'
                        : 'bg-[#2B3644] hover:bg-[#364455] border-[#3D4C5E] text-[#E8EAED]'
                    }`
              }`}
            >
              <div className={item.accent ? 'text-white' : 'text-[#E8EAED]'}>
                {item.svg}
              </div>
              <span className="text-[11px] font-semibold leading-none">{item.label}</span>
            </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
