import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, X } from 'lucide-react';
import { InputSwitchMode, PlcMemory } from '../types/plc';
import { compareBitAddresses, parseBitAddress } from '../engine/plcEngine';
import { useI18n } from '../i18n/LanguageContext';
import { BACK_PRIORITY, useBackLayer } from '../utils/backStack';

interface IORackProps {
  memory: PlcMemory;
  symbols: Record<string, string>;
  programBitAddresses: string[];
  customIO: string[];
  isRunning: boolean;
  switchMode: InputSwitchMode;
  isMinimized: boolean;
  onToggleMinimize: () => void;
  onChangeSwitchMode: (mode: InputSwitchMode) => void;
  onSetInput: (addr: string, value: boolean) => void;
  onToggleInput: (addr: string) => void;
  onToggleMarker: (addr: string) => void;
  onSetWord: (wordAddr: string, value: number) => void;
  onSetAI0: (value: number) => void;
  onSetAnalogChannel?: (channel: string, raw: number) => void;
  onAddCustomIO: (addr: string) => void;
  onRemoveCustomIO: (addr: string) => void;
}

type RackBank = 'byte0' | 'byte1' | 'markers' | 'words';

const WORD_ADDRS = ['MW0', 'MW2', 'MW4', 'MW6', 'MW8'];

export const IORack: React.FC<IORackProps> = ({
  memory,
  symbols,
  programBitAddresses,
  customIO,
  isRunning,
  switchMode,
  isMinimized,
  onToggleMinimize,
  onChangeSwitchMode,
  onSetInput,
  onToggleInput,
  onToggleMarker,
  onSetWord,
  onSetAI0,
  onSetAnalogChannel,
  onAddCustomIO,
  onRemoveCustomIO,
}) => {
  const { t } = useI18n();
  const [bank, setBank] = useState<RackBank>('byte0');
  const [showAddForm, setShowAddForm] = useState(false);
  useBackLayer(showAddForm, () => setShowAddForm(false), BACK_PRIORITY.inlineForm);
  const [draftAddr, setDraftAddr] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null);
  const [mBitsCollapsed, setMBitsCollapsed] = useState<boolean>(() => {
    try { return window.localStorage.getItem('simatic-io-mbits-collapsed') === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { window.localStorage.setItem('simatic-io-mbits-collapsed', mBitsCollapsed ? '1' : '0'); } catch {}
  }, [mBitsCollapsed]);
  const mBitsToggle = (
    <button type="button" onClick={() => setMBitsCollapsed(v => !v)} aria-expanded={!mBitsCollapsed}
      aria-label={mBitsCollapsed ? t('inst.expand') : t('inst.minimize')}
      className="inline-flex items-center gap-1 min-h-[32px] px-2 rounded-md bg-[#2B3644] hover:bg-[#364455] border border-[#3D4C5E] text-[#E8EAED] text-[10px] font-semibold cursor-pointer whitespace-nowrap">
      {mBitsCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      <span>{mBitsCollapsed ? t('inst.expand') : t('inst.minimize')}</span>
    </button>
  );

  const byteIdx = bank === 'byte1' ? 1 : 0;
  const inputAddrs = Array.from({ length: 8 }, (_, b) => `I${byteIdx}.${b}`);
  const outputAddrs = Array.from({ length: 8 }, (_, b) => `Q${byteIdx}.${b}`);

  const baseMarkerAddrs = useMemo(
    () => [
      ...Array.from({ length: 8 }, (_, b) => `M0.${b}`),
      ...Array.from({ length: 8 }, (_, b) => `M1.${b}`),
    ],
    []
  );

  // All custom-added addresses + any I/Q/M addresses used in the loaded program outside Byte 0
  const extraMainAddrs = useMemo(() => {
    const set = new Set<string>();
    for (const addr of customIO) {
      const parsed = parseBitAddress(addr);
      if (parsed) set.add(parsed.canonical);
    }
    for (const addr of programBitAddresses) {
      const parsed = parseBitAddress(addr);
      if (parsed && parsed.byte !== 0) {
        set.add(parsed.canonical);
      }
    }
    return Array.from(set).sort(compareBitAddresses);
  }, [customIO, programBitAddresses]);

  // Extra M bits outside M0.0–M1.7 for the M Bits tab
  const extraMarkerAddrs = useMemo(() => {
    const set = new Set<string>();
    for (const addr of extraMainAddrs) {
      const parsed = parseBitAddress(addr);
      if (parsed && parsed.kind === 'M' && parsed.byte >= 2) {
        set.add(parsed.canonical);
      }
    }
    return Array.from(set).sort(compareBitAddresses);
  }, [extraMainAddrs]);

  // Extra I/Q bits outside Byte 0 & Byte 1 for the I1/Q1 tab
  const extraByte1TabAddrs = useMemo(() => {
    const set = new Set<string>();
    for (const addr of extraMainAddrs) {
      const parsed = parseBitAddress(addr);
      if (parsed && (parsed.kind === 'I' || parsed.kind === 'Q') && parsed.byte !== 1) {
        set.add(parsed.canonical);
      }
    }
    return Array.from(set).sort(compareBitAddresses);
  }, [extraMainAddrs]);

  const customSet = useMemo(() => new Set(customIO), [customIO]);

  const activeTimers = Object.entries(memory.timers).filter(
    ([, t]) => t.etMs > 0 || t.q || t.latched
  );
  const activeCounters = Object.entries(memory.counters).filter(
    ([, c]) => c.cv > 0 || c.q
  );

  const activeInputCount = useMemo(
    () => Object.values(memory.inputs).filter(Boolean).length,
    [memory.inputs]
  );
  const activeOutputCount = useMemo(
    () => (isRunning ? Object.values(memory.outputs).filter(Boolean).length : 0),
    [isRunning, memory.outputs]
  );

  const handleSubmitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseBitAddress(draftAddr);
    if (!parsed) {
      setAddError(t('io.errInvalidAddr'));
      setAddedFeedback(null);
      return;
    }
    if ((parsed.kind === 'I' || parsed.kind === 'Q') && parsed.byte === 0) {
      setAddError(t('io.errAlreadyByte0', { addr: parsed.canonical }));
      setAddedFeedback(null);
      return;
    }
    if (customSet.has(parsed.canonical)) {
      setAddError(t('io.errAlreadyAdded', { addr: parsed.canonical }));
      setAddedFeedback(null);
      return;
    }

    onAddCustomIO(parsed.canonical);
    setDraftAddr('');
    setAddError(null);
    setAddedFeedback(t('io.addedMsg', { addr: parsed.canonical }));
    if (
      bank === 'words' ||
      (bank === 'byte1' && (parsed.kind === 'M' || parsed.byte !== 1)) ||
      (bank === 'markers' && parsed.kind !== 'M')
    ) {
      setBank('byte0');
    }
  };

  const renderInputButton = (addr: string) => {
    const isOn = Boolean(memory.inputs[addr]);
    const sym = symbols[addr];
    return (
      <button
        key={addr}
        type="button"
        onClick={() => {
          if (switchMode === 'latch') onToggleInput(addr);
        }}
        onPointerDown={() => {
          if (switchMode === 'momentary') onSetInput(addr, true);
        }}
        onPointerUp={() => {
          if (switchMode === 'momentary') onSetInput(addr, false);
        }}
        onPointerLeave={() => {
          if (switchMode === 'momentary' && isOn) onSetInput(addr, false);
        }}
        onPointerCancel={() => {
          if (switchMode === 'momentary') onSetInput(addr, false);
        }}
        aria-pressed={isOn}
        className={`min-w-[58px] min-h-[60px] px-1.5 py-1.5 rounded-md border flex flex-col items-center justify-between transition-all active:scale-[0.96] cursor-pointer touch-manipulation ${
          isOn
            ? 'io-on bg-[#22C55E] border-[#22C55E] text-white shadow-inner'
            : 'bg-[#131922] hover:bg-[#1E2733] border-[#2B3644] text-[#A7B0BC]'
        }`}
      >
        <span
          className={`w-7 h-1.5 rounded-sm transition-colors ${
            isOn
              ? 'bg-white'
              : 'bg-[#19212C] border border-[#2B3644]'
          }`}
        />
        <span className={`text-xs font-mono font-bold tabular-nums leading-none ${isOn ? 'text-white' : 'text-[#E8EAED]'}`}>
          {addr}
        </span>
        <span className={`text-[9px] font-mono truncate max-w-[52px] leading-none ${isOn ? 'text-white' : 'text-[#A7B0BC]'}`}>
          {sym || (isOn ? 'ON' : 'OFF')}
        </span>
      </button>
    );
  };

  const renderOutputTile = (addr: string) => {
    const isOn = isRunning && Boolean(memory.outputs[addr]);
    const sym = symbols[addr];
    return (
      <div
        key={addr}
        className={`min-w-[58px] min-h-[60px] px-1.5 py-1.5 rounded-md border flex flex-col items-center justify-between ${
          isOn
            ? 'io-on bg-[#22C55E] border-[#22C55E] text-white'
            : 'bg-[#131922] border-[#2B3644] text-[#A7B0BC]'
        }`}
      >
        <span
          className={`w-7 h-1.5 rounded-sm transition-colors ${
            isOn
              ? 'bg-white'
              : 'bg-[#19212C] border border-[#2B3644]'
          }`}
        />
        <span className={`text-xs font-mono font-bold tabular-nums leading-none ${isOn ? 'text-white' : 'text-[#E8EAED]'}`}>
          {addr}
        </span>
        <span className={`text-[9px] font-mono truncate max-w-[52px] leading-none ${isOn ? 'text-white' : 'text-[#A7B0BC]'}`}>
          {sym || (isOn ? 'HIGH' : 'LOW')}
        </span>
      </div>
    );
  };

  const renderMarkerButton = (addr: string) => {
    const isOn = Boolean(memory.markers[addr]);
    const sym = symbols[addr];
    return (
      <button
        key={addr}
        type="button"
        onClick={() => onToggleMarker(addr)}
        aria-pressed={isOn}
        className={`min-w-[58px] min-h-[60px] px-1.5 py-1.5 rounded-md border flex flex-col items-center justify-between transition-all active:scale-[0.96] cursor-pointer touch-manipulation ${
          isOn
            ? 'io-on bg-[#22C55E] border-[#22C55E] text-white shadow-[0_0_14px_rgba(34,197,94,0.65)] ring-1 ring-[#86EFAC]'
            : 'bg-[#131922] hover:bg-[#1E2733] border-[#2B3644] text-[#A7B0BC] opacity-80'
        }`}
      >
        <span
          className={`w-7 h-1.5 rounded-sm ${
            isOn
              ? 'bg-white'
              : 'bg-[#19212C] border border-[#2B3644]'
          }`}
        />
        <span className={`text-xs font-mono font-bold tabular-nums leading-none ${isOn ? 'text-white' : 'text-[#E8EAED]'}`}>
          {addr}
        </span>
        <span className={`text-[9px] font-mono truncate max-w-[52px] leading-none ${isOn ? 'text-white font-bold' : 'text-[#A7B0BC]'}`}>
          {sym || (isOn ? 'ON' : 'OFF')}
        </span>
      </button>
    );
  };

  const renderAnyBitTile = (addr: string) => {
    const parsed = parseBitAddress(addr);
    if (!parsed) return null;
    const isCustom = customSet.has(parsed.canonical);
    const tile =
      parsed.kind === 'I'
        ? renderInputButton(parsed.canonical)
        : parsed.kind === 'Q'
          ? renderOutputTile(parsed.canonical)
          : renderMarkerButton(parsed.canonical);

    if (!isCustom) {
      return <div key={parsed.canonical} className="shrink-0">{tile}</div>;
    }

    return (
      <div key={parsed.canonical} className="relative shrink-0">
        {tile}
        <button
          type="button"
          onClick={() => onRemoveCustomIO(parsed.canonical)}
          aria-label={t('io.removeAria', { addr: parsed.canonical })}
          title={t('io.removeAria', { addr: parsed.canonical })}
          className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] hover:text-white border border-[#3D4C5E] flex items-center justify-center shadow-md cursor-pointer z-10"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  if (isMinimized) {
    return (
      <div className="w-full shrink-0 bg-[#1E2733] border-t border-[#2B3644] select-none">
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-expanded={false}
          aria-label={t('io.expandAria')}
          className="w-full max-w-6xl mx-auto min-h-[44px] px-3 flex items-center justify-between gap-2 text-xs hover:bg-[#2B3644]/60 active:bg-[#2B3644] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-white whitespace-nowrap">
              {t('io.panelTitle')}
            </span>
            <span
              dir="ltr"
              className="text-[11px] font-mono text-[#E8EAED] whitespace-nowrap tabular-nums"
            >
              I ON:{activeInputCount}
            </span>
            <span
              dir="ltr"
              className="text-[11px] font-mono text-[#E8EAED] whitespace-nowrap tabular-nums"
            >
              Q ON:{activeOutputCount}
            </span>
            {extraMainAddrs.length > 0 && (
              <span className="text-[10px] font-mono text-[#A7B0BC] truncate">
                {t('io.extraCount', { count: extraMainAddrs.length })}
              </span>
            )}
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
    <div className="w-full shrink-0 bg-[#1E2733] border-t border-[#2B3644] select-none">
      <div className="w-full max-w-6xl mx-auto">
        {/* Rack controls row: scrollable tabs/+ Add/Latch-Push + pinned Minimize (>=44px) */}
        <div className="px-2.5 pt-1.5 pb-1.5 flex items-center gap-1.5">
          <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1 bg-[#19212C] p-0.5 rounded-lg border border-[#2B3644] shrink-0">
              {(
                [
                  { id: 'byte0', label: t('io.tab.byte0') },
                  { id: 'byte1', label: t('io.tab.byte1') },
                  { id: 'markers', label: t('io.tab.markers') },
                  { id: 'words', label: t('io.tab.words') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBank(opt.id)}
                  className={`min-h-[44px] px-2.5 rounded-md text-[11px] font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    bank === opt.id
                      ? 'bg-[#2B3644] text-white border border-[#E8EAED]'
                      : 'text-[#A7B0BC] hover:text-[#E8EAED] border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setShowAddForm((prev) => !prev);
                setAddError(null);
                setAddedFeedback(null);
              }}
              aria-expanded={showAddForm}
              className={`min-h-[44px] px-2.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showAddForm
                  ? 'bg-[#2B3644] text-white border-[#E8EAED]'
                  : 'bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border-[#3D4C5E]'
              }`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{t('io.add')}</span>
            </button>

            {(bank === 'byte0' || bank === 'byte1') && (
              <div className="flex items-center gap-1 bg-[#19212C] p-0.5 rounded-lg border border-[#2B3644] shrink-0">
                <button
                  type="button"
                  onClick={() => onChangeSwitchMode('latch')}
                  className={`min-h-[44px] px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap border ${
                    switchMode === 'latch'
                      ? 'bg-[#2B3644] text-white border-[#E8EAED]'
                      : 'bg-[#2B3644]/40 text-[#A7B0BC] hover:text-[#E8EAED] border-transparent'
                  }`}
                >
                  {t('io.latch')}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSwitchMode('momentary')}
                  className={`min-h-[44px] px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap border ${
                    switchMode === 'momentary'
                      ? 'bg-[#2B3644] text-white border-[#E8EAED]'
                      : 'bg-[#2B3644]/40 text-[#A7B0BC] hover:text-[#E8EAED] border-transparent'
                  }`}
                >
                  {t('io.push')}
                </button>
              </div>
            )}

            {bank === 'words' && (
              <span
                dir="ltr"
                className="font-mono text-[11px] text-[#E8EAED] whitespace-nowrap shrink-0 tabular-nums px-1"
              >
                BR={memory.br ? 1 : 0}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleMinimize}
            aria-expanded={true}
            aria-label={t('io.minimizeAria')}
            className="shrink-0 min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ChevronDown className="w-4 h-4 text-[#E8EAED] shrink-0" />
            <span>{t('inst.minimize')}</span>
          </button>
        </div>

        {/* Inline + Add custom I/Q/M address entry */}
        {showAddForm && (
          <form
            onSubmit={handleSubmitAdd}
            className="px-2.5 pb-2 space-y-1.5"
          >
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={draftAddr}
                onChange={(e) => {
                  setDraftAddr(e.target.value.toUpperCase());
                  if (addError) setAddError(null);
                  if (addedFeedback) setAddedFeedback(null);
                }}
                placeholder={t('io.addPlaceholder')}
                aria-label={t('io.customAria')}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                className="flex-1 min-w-0 min-h-[44px] px-3 rounded-lg bg-[#131922] border border-[#2B3644] focus:border-[#E8EAED] focus:outline-none font-mono text-xs font-semibold text-white placeholder:text-[#A7B0BC]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-3.5 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-white border border-[#3D4C5E] text-xs font-semibold shrink-0 cursor-pointer"
              >
                {t('io.add')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(false);
                  setAddError(null);
                  setAddedFeedback(null);
                }}
                aria-label={t('io.closeAddAria')}
                className="min-h-[44px] min-w-[44px] rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {addError && (
              <p role="alert" className="text-[11px] text-[#E8EAED] font-medium px-0.5">
                {addError}
              </p>
            )}
            {addedFeedback && !addError && (
              <p className="text-[11px] text-[#E8EAED] font-medium px-0.5">
                {t('io.addedHint', { feedback: addedFeedback })}
              </p>
            )}
          </form>
        )}

        {/* Scrollable I/O Rack body */}
        <div className="px-2.5 pb-2.5 max-h-[34dvh] overflow-y-auto overflow-x-hidden space-y-2 tia-scroll">
          {bank === 'byte0' && (
            <>
              {/* Automatically shown program addresses (outside Byte 0) + user-added custom addresses */}
              {extraMainAddrs.length > 0 && (
                <div className="overflow-x-auto tia-scroll">
                  <div className="bg-[#19212C] border border-[#2B3644] rounded-lg p-1.5 inline-flex flex-col gap-1 min-w-full">
                    <div className="px-1 flex items-center justify-between text-[10px] font-mono text-[#E8EAED] font-semibold gap-3">
                      <span>{t('io.programCustomTitle', { count: extraMainAddrs.length })}</span>
                      <span className="inline-flex items-center gap-2">
                        <span className="text-[#A7B0BC]">
                          {switchMode === 'latch' ? t('io.latch') : t('io.push')} ·{' '}
                          {isRunning ? t('topbar.run') : t('topbar.stop')}
                        </span>
                        {mBitsToggle}
                      </span>
                    </div>
                    {!mBitsCollapsed && (
                      <div dir="ltr" className="flex items-center gap-1.5 pt-1.5 pr-1.5">
                        {extraMainAddrs.map((addr) => renderAnyBitTile(addr))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Standard Byte 0 DI + DO Rack */}
              <div className="overflow-x-auto tia-scroll">
                <div className="flex items-stretch gap-3 min-w-max">
                  <div className="bg-[#19212C] border border-[#2B3644] rounded-lg p-1.5 flex flex-col gap-1">
                    <div className="px-1 flex items-center justify-between text-[10px] font-mono text-[#E8EAED] font-semibold gap-3">
                      <span>{t('io.diByte', { n: 0 })}</span>
                      <span className="text-[#A7B0BC]">
                        {switchMode === 'latch' ? t('io.tapToggle') : t('io.tapHold')}
                      </span>
                    </div>
                    <div dir="ltr" className="flex items-center gap-1.5">
                      {inputAddrs.map((addr) => renderInputButton(addr))}
                    </div>
                  </div>

                  <div className="bg-[#19212C] border border-[#2B3644] rounded-lg p-1.5 flex flex-col gap-1">
                    <div className="px-1 flex items-center justify-between text-[10px] font-mono text-[#E8EAED] font-semibold gap-3">
                      <span>{t('io.doByte', { n: 0 })}</span>
                      <span className="text-[#A7B0BC]">
                        {isRunning ? t('io.livePiq') : t('io.stopZero')}
                      </span>
                    </div>
                    <div dir="ltr" className="flex items-center gap-1.5">
                      {outputAddrs.map((addr) => renderOutputTile(addr))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {bank === 'byte1' && (
            <div className="overflow-x-auto tia-scroll">
              <div className="flex items-stretch gap-3 min-w-max">
                <div className="bg-[#19212C] border border-[#2B3644] rounded-lg p-1.5 flex flex-col gap-1">
                  <div className="px-1 flex items-center justify-between text-[10px] font-mono text-[#E8EAED] font-semibold gap-3">
                    <span>{t('io.diByte', { n: 1 })}</span>
                    <span className="text-[#A7B0BC]">
                      {switchMode === 'latch' ? t('io.tapToggle') : t('io.tapHold')}
                    </span>
                  </div>
                  <div dir="ltr" className="flex items-center gap-1.5">
                    {inputAddrs.map((addr) => renderInputButton(addr))}
                  </div>
                </div>

                <div className="bg-[#19212C] border border-[#2B3644] rounded-lg p-1.5 flex flex-col gap-1">
                  <div className="px-1 flex items-center justify-between text-[10px] font-mono text-[#E8EAED] font-semibold gap-3">
                    <span>{t('io.doByte', { n: 1 })}</span>
                    <span className="text-[#A7B0BC]">
                      {isRunning ? t('io.livePiq') : t('io.stopZero')}
                    </span>
                  </div>
                  <div dir="ltr" className="flex items-center gap-1.5">
                    {outputAddrs.map((addr) => renderOutputTile(addr))}
                  </div>
                </div>

                {extraByte1TabAddrs.length > 0 && (
                  <div className="bg-[#19212C] border border-[#2B3644] rounded-lg p-1.5 flex flex-col gap-1">
                    <div className="px-1 flex items-center justify-between text-[10px] font-mono text-[#E8EAED] font-semibold">
                      <span>{t('io.extraCustomTitle')}</span>
                    </div>
                    <div dir="ltr" className="flex items-center gap-1.5 pt-1.5 pr-1.5">
                      {extraByte1TabAddrs.map((addr) => renderAnyBitTile(addr))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {bank === 'markers' && (
            <div className="overflow-x-auto tia-scroll">
              <div className="bg-[#19212C] border border-[#2B3644] rounded-lg p-1.5 inline-flex flex-col gap-1 min-w-max">
                <div className="px-1 flex items-center justify-between text-[10px] font-mono text-[#E8EAED] font-semibold">
                  <span>{t('io.markersHeader', { br: memory.br ? 1 : 0 })}</span>
                  <span className="inline-flex items-center gap-2 ms-3">
                    <span className="text-[#A7B0BC]">{t('io.tapForce')}</span>
                    {mBitsToggle}
                  </span>
                </div>
                {!mBitsCollapsed && (
                  <div dir="ltr" className="flex items-center gap-1.5 pt-1 pr-1.5">
                    {baseMarkerAddrs.map((addr) => renderAnyBitTile(addr))}
                    {extraMarkerAddrs.map((addr) => renderAnyBitTile(addr))}
                  </div>
                )}
              </div>
            </div>
          )}

          {bank === 'words' && (
            <div className="overflow-x-auto tia-scroll">
              <div className="flex items-stretch gap-3 min-w-max">
                {/* Word Memory Registers MW0..MW8 + IW0 */}
                <div className="bg-[#19212C] border border-[#2B3644] rounded-lg p-1.5 flex flex-col gap-1">
                  <div className="px-1 text-[10px] font-mono text-[#E8EAED] font-semibold">
                    {t('io.wordRegisters')}
                  </div>
                  <div dir="ltr" className="flex items-center gap-1.5">
                    {WORD_ADDRS.map((mw) => (
                      <div
                        key={mw}
                        className="flex flex-col items-center bg-[#1E2733] border border-[#2B3644] rounded-md px-1.5 py-1 min-w-[74px]"
                      >
                        <label className="text-[10px] font-mono font-bold text-[#E8EAED] mb-0.5">
                          {mw}
                        </label>
                        <input
                          type="number"
                          value={memory.words[mw] ?? 0}
                          onChange={(e) => onSetWord(mw, parseFloat(e.target.value) || 0)}
                          className="w-16 min-h-[36px] px-1.5 rounded bg-[#131922] border border-[#2B3644] text-white font-mono text-xs font-bold text-center tabular-nums focus:outline-none focus:border-[#E8EAED]"
                        />
                      </div>
                    ))}
                    <div className="flex flex-col items-center bg-[#1E2733] border border-[#2B3644] rounded-md px-1.5 py-1 min-w-[74px]">
                      <label className="text-[10px] font-mono font-bold text-[#E8EAED] mb-0.5">
                        PIW0
                      </label>
                      <input
                        type="number"
                        value={memory.ai0}
                        onChange={(e) => onSetAI0(parseFloat(e.target.value) || 0)}
                        className="w-16 min-h-[36px] px-1.5 rounded bg-[#131922] border border-[#2B3644] text-white font-mono text-xs font-bold text-center tabular-nums focus:outline-none focus:border-[#E8EAED]"
                      />
                      <input
                        type="range"
                        min={0}
                        max={27648}
                        step={1}
                        value={Math.min(27648, Math.max(0, memory.ai0 || 0))}
                        onChange={(e) => onSetAI0(parseFloat(e.target.value) || 0)}
                        className="w-16 mt-1 accent-emerald-400"
                        aria-label="PIW0 slider"
                      />
                    </div>
                    <div className="flex flex-col items-center bg-[#1E2733] border border-[#2B3644] rounded-md px-1.5 py-1 min-w-[74px]">
                      <label className="text-[10px] font-mono font-bold text-[#E8EAED] mb-0.5">
                        PIW2
                      </label>
                      <input
                        type="number"
                        value={memory.ai?.['PIW2'] ?? 0}
                        onChange={(e) => onSetAnalogChannel?.('PIW2', parseFloat(e.target.value) || 0)}
                        className="w-16 min-h-[36px] px-1.5 rounded bg-[#131922] border border-[#2B3644] text-white font-mono text-xs font-bold text-center tabular-nums focus:outline-none focus:border-[#E8EAED]"
                      />
                      <input
                        type="range"
                        min={0}
                        max={27648}
                        step={1}
                        value={Math.min(27648, Math.max(0, memory.ai?.['PIW2'] ?? 0))}
                        onChange={(e) => onSetAnalogChannel?.('PIW2', parseFloat(e.target.value) || 0)}
                        className="w-16 mt-1 accent-emerald-400"
                        aria-label="PIW2 slider"
                      />
                    </div>
                    {(['PQW0', 'PQW2'] as const).map((ch) => (
                      <div
                        key={ch}
                        className="flex flex-col items-center bg-[#19212C] border border-dashed border-[#2B3644] rounded-md px-1.5 py-1 min-w-[74px]"
                      >
                        <label className="text-[10px] font-mono font-bold text-[#A7B0BC] mb-0.5">
                          {ch}
                        </label>
                        <span className="min-h-[36px] flex items-center text-white font-mono text-xs font-bold tabular-nums">
                          {Math.round(memory.aq?.[ch] ?? 0)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Active Timers & Counters Live Monitor */}
                <div className="bg-[#19212C] border border-[#2B3644] rounded-lg p-1.5 flex flex-col gap-1 min-w-[160px]">
                  <div className="px-1 text-[10px] font-mono text-[#E8EAED] font-semibold">
                    {t('io.activeTimersCounters')}
                  </div>
                  <div dir="ltr" className="flex items-center gap-1.5 flex-1">
                    {activeTimers.length === 0 && activeCounters.length === 0 ? (
                      <span className="px-2 text-[11px] font-mono text-[#A7B0BC]">
                        {t('io.idleNoTC')}
                      </span>
                    ) : (
                      <>
                        {activeTimers.map(([k, tmr]) => (
                          <div
                            key={k}
                            className={`px-2 py-1 rounded border font-mono text-[11px] tabular-nums ${
                              tmr.q
                                ? 'bg-[#2B3644] border-[#E8EAED] text-white'
                                : 'bg-[#1E2733] border-[#2B3644] text-[#E8EAED]'
                            }`}
                          >
                            <div className="font-bold">{k} · Q={tmr.q ? 1 : 0}</div>
                            <div className="text-[10px] text-[#A7B0BC]">
                              ET {(tmr.etMs / 1000).toFixed(1)}s
                            </div>
                          </div>
                        ))}
                        {activeCounters.map(([k, c]) => (
                          <div
                            key={k}
                            className={`px-2 py-1 rounded border font-mono text-[11px] tabular-nums ${
                              c.q
                                ? 'bg-[#2B3644] border-[#E8EAED] text-white'
                                : 'bg-[#1E2733] border-[#2B3644] text-[#E8EAED]'
                            }`}
                          >
                            <div className="font-bold">{k} · Q={c.q ? 1 : 0}</div>
                            <div className="text-[10px] text-[#A7B0BC]">
                              CV={c.cv} / PV={c.pv}
                            </div>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
