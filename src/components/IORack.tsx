import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, X } from 'lucide-react';
import { InputSwitchMode, PlcMemory } from '../types/plc';
import { compareBitAddresses, parseBitAddress } from '../engine/plcEngine';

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
  onAddCustomIO,
  onRemoveCustomIO,
}) => {
  const [bank, setBank] = useState<RackBank>('byte0');
  const [showAddForm, setShowAddForm] = useState(false);
  const [draftAddr, setDraftAddr] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null);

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
      setAddError('Enter a bit address like I10.0, I1.5, Q1.2, or M2.0 (bit 0–7).');
      setAddedFeedback(null);
      return;
    }
    if ((parsed.kind === 'I' || parsed.kind === 'Q') && parsed.byte === 0) {
      setAddError(`${parsed.canonical} is already on Byte 0.`);
      setAddedFeedback(null);
      return;
    }
    if (customSet.has(parsed.canonical)) {
      setAddError(`${parsed.canonical} is already added.`);
      setAddedFeedback(null);
      return;
    }

    onAddCustomIO(parsed.canonical);
    setDraftAddr('');
    setAddError(null);
    setAddedFeedback(`Added ${parsed.canonical}`);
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
            ? 'bg-emerald-950/80 border-emerald-400 text-emerald-100 shadow-inner'
            : 'bg-[#1a2739] hover:bg-[#22334a] border-[#314764] text-slate-200'
        }`}
      >
        <span
          className={`w-7 h-1.5 rounded-sm transition-colors ${
            isOn
              ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
              : 'bg-[#0e1622] border border-[#2a3d57]'
          }`}
        />
        <span className="text-xs font-mono font-bold tabular-nums leading-none">
          {addr}
        </span>
        <span className="text-[9px] font-mono text-slate-400 truncate max-w-[52px] leading-none">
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
            ? 'bg-emerald-950/70 border-emerald-400/90 text-emerald-100'
            : 'bg-[#162131] border-[#26374f] text-slate-300'
        }`}
      >
        <span
          className={`w-7 h-1.5 rounded-sm transition-colors ${
            isOn
              ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
              : 'bg-[#0c131d] border border-[#25364e]'
          }`}
        />
        <span className="text-xs font-mono font-bold tabular-nums leading-none">
          {addr}
        </span>
        <span className="text-[9px] font-mono text-slate-400 truncate max-w-[52px] leading-none">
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
        className={`min-w-[58px] min-h-[60px] px-1.5 py-1.5 rounded-md border flex flex-col items-center justify-between transition-all active:scale-[0.96] cursor-pointer ${
          isOn
            ? 'bg-sky-950/80 border-sky-400 text-sky-100'
            : 'bg-[#1a2739] hover:bg-[#22334a] border-[#314764] text-slate-200'
        }`}
      >
        <span
          className={`w-7 h-1.5 rounded-sm ${
            isOn
              ? 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]'
              : 'bg-[#0e1622] border border-[#2a3d57]'
          }`}
        />
        <span className="text-xs font-mono font-bold tabular-nums leading-none">
          {addr}
        </span>
        <span className="text-[9px] font-mono text-slate-400 truncate max-w-[52px] leading-none">
          {sym || (isOn ? '1' : '0')}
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
          aria-label={`Remove ${parsed.canonical}`}
          title={`Remove ${parsed.canonical}`}
          className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-[#1e3048] hover:bg-red-600 text-slate-200 hover:text-white border border-[#3c5980] flex items-center justify-center shadow-md cursor-pointer z-10"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  if (isMinimized) {
    return (
      <div className="w-full shrink-0 bg-[#152234] border-t border-[#283c56] select-none">
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-expanded={false}
          aria-label="Expand I/O panel"
          className="w-full max-w-6xl mx-auto min-h-[44px] px-3 flex items-center justify-between gap-2 text-xs hover:bg-[#1a2b42] active:bg-[#1f3450] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-sky-200 whitespace-nowrap">I/O Panel</span>
            <span className="text-[11px] font-mono text-emerald-300 whitespace-nowrap tabular-nums">
              I ON:{activeInputCount}
            </span>
            <span className="text-[11px] font-mono text-amber-300 whitespace-nowrap tabular-nums">
              Q ON:{activeOutputCount}
            </span>
            {extraMainAddrs.length > 0 && (
              <span className="text-[10px] font-mono text-slate-400 truncate">
                +{extraMainAddrs.length} extra
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1 text-sky-300 font-semibold shrink-0 whitespace-nowrap">
            <ChevronUp className="w-4 h-4 shrink-0" />
            <span>Expand</span>
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="w-full shrink-0 bg-[#152234] border-t border-[#283c56] select-none">
      <div className="w-full max-w-6xl mx-auto">
        {/* Rack controls row: scrollable left tabs/+ Add/Latch-Push + pinned top-right Minimize (>=44px) */}
        <div className="px-2.5 pt-1.5 pb-1.5 flex items-center gap-1.5">
          <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1 bg-[#101a28] p-0.5 rounded-lg border border-[#24364e] shrink-0">
              {(
                [
                  { id: 'byte0', label: 'I0 / Q0' },
                  { id: 'byte1', label: 'I1 / Q1' },
                  { id: 'markers', label: 'M Bits' },
                  { id: 'words', label: 'MW / TC' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBank(opt.id)}
                  className={`min-h-[44px] px-2.5 rounded-md text-[11px] font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    bank === opt.id
                      ? 'bg-[#223957] text-sky-200'
                      : 'text-slate-400 hover:text-slate-200'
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
                  ? 'bg-sky-600 text-white border-sky-400'
                  : 'bg-[#101a28] text-sky-300 border-[#2b4260] hover:bg-[#19283d]'
              }`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Add</span>
            </button>

            {(bank === 'byte0' || bank === 'byte1') && (
              <div className="flex items-center gap-1 bg-[#101a28] p-0.5 rounded-lg border border-[#24364e] shrink-0">
                <button
                  type="button"
                  onClick={() => onChangeSwitchMode('latch')}
                  className={`min-h-[44px] px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    switchMode === 'latch'
                      ? 'bg-[#223957] text-sky-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Latch
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSwitchMode('momentary')}
                  className={`min-h-[44px] px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    switchMode === 'momentary'
                      ? 'bg-[#223957] text-sky-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Push
                </button>
              </div>
            )}

            {bank === 'words' && (
              <span className="font-mono text-[11px] text-sky-300 whitespace-nowrap shrink-0 tabular-nums px-1">
                BR={memory.br ? 1 : 0}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleMinimize}
            aria-expanded={true}
            aria-label="Minimize I/O panel"
            className="shrink-0 min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-[#101a28] hover:bg-[#1b2c43] text-slate-200 border border-[#2b4260] text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ChevronDown className="w-4 h-4 text-sky-300 shrink-0" />
            <span>Minimize</span>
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
                placeholder="I10.0, I1.5, Q1.2, M2.0"
                aria-label="Custom I/O bit address"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                className="flex-1 min-w-0 min-h-[44px] px-3 rounded-lg bg-[#0d1623] border border-[#314a6b] focus:border-sky-400 focus:outline-none font-mono text-xs font-semibold text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="submit"
                className="min-h-[44px] px-3.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white border border-sky-400/70 text-xs font-semibold shrink-0 cursor-pointer"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(false);
                  setAddError(null);
                  setAddedFeedback(null);
                }}
                aria-label="Close Add address form"
                className="min-h-[44px] min-w-[44px] rounded-lg bg-[#101a28] hover:bg-[#1a293d] text-slate-300 border border-[#283c56] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {addError && (
              <p role="alert" className="text-[11px] text-red-300 font-medium px-0.5">
                {addError}
              </p>
            )}
            {addedFeedback && !addError && (
              <p className="text-[11px] text-emerald-300 font-medium px-0.5">
                {addedFeedback} — tap it below or add another address.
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
                  <div className="bg-[#111b29] border border-sky-500/40 rounded-lg p-1.5 inline-flex flex-col gap-1 min-w-full">
                    <div className="px-1 flex items-center justify-between text-[10px] font-mono text-sky-300 font-semibold gap-3">
                      <span>Program & Custom I/O ({extraMainAddrs.length})</span>
                      <span className="text-slate-400">
                        {switchMode === 'latch' ? 'Latch' : 'Push'} · {isRunning ? 'RUN' : 'STOP'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1.5 pr-1.5">
                      {extraMainAddrs.map((addr) => renderAnyBitTile(addr))}
                    </div>
                  </div>
                </div>
              )}

              {/* Standard Byte 0 DI + DO Rack */}
              <div className="overflow-x-auto tia-scroll">
                <div className="flex items-stretch gap-3 min-w-max">
                  <div className="bg-[#111b29] border border-[#2a3d57] rounded-lg p-1.5 flex flex-col gap-1">
                    <div className="px-1 flex items-center justify-between text-[10px] font-mono text-sky-300 font-semibold">
                      <span>DI 8x24VDC · Byte 0</span>
                      <span className="text-slate-500">
                        Tap to {switchMode === 'latch' ? 'toggle' : 'hold'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {inputAddrs.map((addr) => renderInputButton(addr))}
                    </div>
                  </div>

                  <div className="bg-[#111b29] border border-[#2a3d57] rounded-lg p-1.5 flex flex-col gap-1">
                    <div className="px-1 flex items-center justify-between text-[10px] font-mono text-amber-300 font-semibold">
                      <span>DO 8x24VDC · Byte 0</span>
                      <span className="text-slate-500">{isRunning ? 'Live PIQ' : 'STOP (0)'}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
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
                <div className="bg-[#111b29] border border-[#2a3d57] rounded-lg p-1.5 flex flex-col gap-1">
                  <div className="px-1 flex items-center justify-between text-[10px] font-mono text-sky-300 font-semibold">
                    <span>DI 8x24VDC · Byte 1</span>
                    <span className="text-slate-500">
                      Tap to {switchMode === 'latch' ? 'toggle' : 'hold'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {inputAddrs.map((addr) => renderInputButton(addr))}
                  </div>
                </div>

                <div className="bg-[#111b29] border border-[#2a3d57] rounded-lg p-1.5 flex flex-col gap-1">
                  <div className="px-1 flex items-center justify-between text-[10px] font-mono text-amber-300 font-semibold">
                    <span>DO 8x24VDC · Byte 1</span>
                    <span className="text-slate-500">{isRunning ? 'Live PIQ' : 'STOP (0)'}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {outputAddrs.map((addr) => renderOutputTile(addr))}
                  </div>
                </div>

                {extraByte1TabAddrs.length > 0 && (
                  <div className="bg-[#111b29] border border-sky-500/40 rounded-lg p-1.5 flex flex-col gap-1">
                    <div className="px-1 flex items-center justify-between text-[10px] font-mono text-sky-300 font-semibold">
                      <span>Extra & Custom I/Q</span>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1.5 pr-1.5">
                      {extraByte1TabAddrs.map((addr) => renderAnyBitTile(addr))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {bank === 'markers' && (
            <div className="overflow-x-auto tia-scroll">
              <div className="bg-[#111b29] border border-[#2a3d57] rounded-lg p-1.5 inline-flex flex-col gap-1 min-w-max">
                <div className="px-1 flex items-center justify-between text-[10px] font-mono text-sky-300 font-semibold">
                  <span>Memory Markers (M0.0 – M1.7) · BR={memory.br ? 1 : 0}</span>
                  <span className="text-slate-500 ml-3">Tap to force bit</span>
                </div>
                <div className="flex items-center gap-1.5 pt-1 pr-1.5">
                  {baseMarkerAddrs.map((addr) => renderAnyBitTile(addr))}
                  {extraMarkerAddrs.map((addr) => renderAnyBitTile(addr))}
                </div>
              </div>
            </div>
          )}

          {bank === 'words' && (
            <div className="overflow-x-auto tia-scroll">
              <div className="flex items-stretch gap-3 min-w-max">
                {/* Word Memory Registers MW0..MW8 + IW0 */}
                <div className="bg-[#111b29] border border-[#2a3d57] rounded-lg p-1.5 flex flex-col gap-1">
                  <div className="px-1 text-[10px] font-mono text-amber-300 font-semibold">
                    Word Registers (MW / IW0)
                  </div>
                  <div className="flex items-center gap-1.5">
                    {WORD_ADDRS.map((mw) => (
                      <div
                        key={mw}
                        className="flex flex-col items-center bg-[#182536] border border-[#2e435e] rounded-md px-1.5 py-1 min-w-[74px]"
                      >
                        <label className="text-[10px] font-mono font-bold text-sky-300 mb-0.5">
                          {mw}
                        </label>
                        <input
                          type="number"
                          value={memory.words[mw] ?? 0}
                          onChange={(e) => onSetWord(mw, parseFloat(e.target.value) || 0)}
                          className="w-16 min-h-[36px] px-1.5 rounded bg-[#0d1520] border border-[#314764] text-amber-200 font-mono text-xs font-bold text-center tabular-nums focus:outline-none focus:border-sky-400"
                        />
                      </div>
                    ))}
                    <div className="flex flex-col items-center bg-[#182536] border border-[#2e435e] rounded-md px-1.5 py-1 min-w-[74px]">
                      <label className="text-[10px] font-mono font-bold text-emerald-300 mb-0.5">
                        IW0
                      </label>
                      <input
                        type="number"
                        value={memory.ai0}
                        onChange={(e) => onSetAI0(parseFloat(e.target.value) || 0)}
                        className="w-16 min-h-[36px] px-1.5 rounded bg-[#0d1520] border border-[#314764] text-emerald-200 font-mono text-xs font-bold text-center tabular-nums focus:outline-none focus:border-sky-400"
                      />
                    </div>
                  </div>
                </div>

                {/* Active Timers & Counters Live Monitor */}
                <div className="bg-[#111b29] border border-[#2a3d57] rounded-lg p-1.5 flex flex-col gap-1 min-w-[160px]">
                  <div className="px-1 text-[10px] font-mono text-sky-300 font-semibold">
                    Active Timers & Counters
                  </div>
                  <div className="flex items-center gap-1.5 flex-1">
                    {activeTimers.length === 0 && activeCounters.length === 0 ? (
                      <span className="px-2 text-[11px] font-mono text-slate-500">
                        Idle (no active T/C)
                      </span>
                    ) : (
                      <>
                        {activeTimers.map(([k, t]) => (
                          <div
                            key={k}
                            className={`px-2 py-1 rounded border font-mono text-[11px] tabular-nums ${
                              t.q
                                ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                                : 'bg-[#182536] border-[#2e435e] text-amber-200'
                            }`}
                          >
                            <div className="font-bold">{k} · Q={t.q ? 1 : 0}</div>
                            <div className="text-[10px] text-slate-300">
                              ET {(t.etMs / 1000).toFixed(1)}s
                            </div>
                          </div>
                        ))}
                        {activeCounters.map(([k, c]) => (
                          <div
                            key={k}
                            className={`px-2 py-1 rounded border font-mono text-[11px] tabular-nums ${
                              c.q
                                ? 'bg-emerald-950/70 border-emerald-400 text-emerald-200'
                                : 'bg-[#182536] border-[#2e435e] text-amber-200'
                            }`}
                          >
                            <div className="font-bold">{k} · Q={c.q ? 1 : 0}</div>
                            <div className="text-[10px] text-slate-300">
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
