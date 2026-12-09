import React, { useMemo, useRef, useState } from 'react';
import { Network, PresetProgram, SchematicTheme } from '../types/plc';
import { generateProgramSTL } from '../engine/stlGenerator';
import type { ProgramValidationSummary } from '../engine/siemensRules';
import { PRESET_PROGRAMS } from '../data/presets';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FolderOpen,
  Info,
  LogOut,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Moon,
  Tag,
  Upload,
  User,
} from 'lucide-react';

export type MenuSection = 'stl' | 'rules' | 'presets' | 'symbols' | 'system';

interface MenuDrawerProps {
  networks: Network[];
  symbols: Record<string, string>;
  validationSummary: ProgramValidationSummary;
  scanIntervalMs: number;
  theme: SchematicTheme;
  section?: MenuSection;
  onChangeSection?: (section: MenuSection) => void;
  onSelectNetwork?: (networkId: string) => void;
  onChangeScanInterval: (ms: number) => void;
  onChangeTheme: (theme: SchematicTheme) => void;
  onLoadPreset: (preset: PresetProgram) => void;
  onUpdateSymbol: (addr: string, label: string) => void;
  onResetIO: () => void;
  onExportJSON: () => void;
  onImportJSON: (jsonText: string) => void;
  username: string;
  isVip: boolean;
  onLogout: () => void;
  onBackToProjects?: () => void;
}

const COMMON_SYMBOL_ADDRS = [
  'I0.0', 'I0.1', 'I0.2', 'I0.3', 'I0.4', 'I0.5', 'I0.6', 'I0.7',
  'Q0.0', 'Q0.1', 'Q0.2', 'Q0.3', 'Q0.4', 'Q0.5', 'Q0.6', 'Q0.7',
  'M0.0', 'M0.1', 'M0.2', 'M0.3', 'T0', 'T1', 'T2', 'C0', 'C1', 'C2',
  'MW0', 'MW2', 'MW4', 'MW6',
];

export const MenuDrawer: React.FC<MenuDrawerProps> = ({
  networks,
  symbols,
  validationSummary,
  scanIntervalMs,
  theme,
  section: controlledSection,
  onChangeSection,
  onSelectNetwork,
  onChangeScanInterval,
  onChangeTheme,
  onLoadPreset,
  onUpdateSymbol,
  onResetIO,
  onExportJSON,
  onImportJSON,
  username,
  isVip,
  onLogout,
  onBackToProjects,
}) => {
  const [internalSection, setInternalSection] = useState<MenuSection>('stl');
  const section = controlledSection ?? internalSection;
  const setSection = (next: MenuSection) => {
    setInternalSection(next);
    onChangeSection?.(next);
  };
  const [copied, setCopied] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stlCode = useMemo(() => generateProgramSTL(networks), [networks]);

  const handleCopySTL = async () => {
    try {
      await navigator.clipboard.writeText(stlCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback for restricted clipboard environments
      setCopied(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        setImportError(null);
        onImportJSON(String(reader.result || ''));
      } catch {
        setImportError('Invalid project JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="w-full shrink-0 bg-[#152234] border-t border-[#283c56] max-h-[56dvh] flex flex-col">
      {/* Signed-in operator bar with Projects & Log out buttons */}
      <div className="w-full max-w-6xl mx-auto px-2.5 pt-2 shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#0f1825] border border-[#24364e]">
          <User className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="text-xs text-slate-300 truncate">
            Signed in as <span className="font-mono font-semibold text-sky-200">{username}</span>
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onBackToProjects && (
            <button
              type="button"
              onClick={onBackToProjects}
              className="min-h-[44px] px-3 rounded-lg bg-[#1d2e45] hover:bg-[#273d5b] text-sky-200 border border-[#355072] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Projects</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] px-3 rounded-lg bg-[#1d2e45] hover:bg-[#273d5b] text-slate-100 border border-[#355072] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-sky-300 shrink-0" />
            <span>Log out</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs inside Menu */}
      <div className="w-full max-w-6xl mx-auto px-2.5 pt-1.5 pb-1.5 shrink-0">
        <div className="flex items-center gap-1 bg-[#0f1825] p-1 rounded-lg border border-[#24364e] overflow-x-auto tia-scroll">
          {(
            [
              { id: 'stl', label: 'STL View', icon: Code2 },
              {
                id: 'rules',
                label: 'Siemens Rules',
                icon:
                  validationSummary.totalErrors > 0 || validationSummary.totalWarnings > 0
                    ? ShieldAlert
                    : ShieldCheck,
              },
              { id: 'presets', label: 'Examples', icon: FolderOpen },
              { id: 'symbols', label: 'Symbols', icon: Tag },
              { id: 'system', label: 'PLC', icon: RotateCcw },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            const ruleBadgeCount =
              item.id === 'rules'
                ? validationSummary.totalErrors + validationSummary.totalWarnings
                : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`min-h-[44px] flex-1 min-w-fit px-2.5 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#223957] text-sky-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    item.id === 'rules'
                      ? validationSummary.totalErrors > 0
                        ? 'text-red-400'
                        : validationSummary.totalWarnings > 0
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      : ''
                  }`}
                />
                <span>{item.label}</span>
                {item.id === 'rules' && ruleBadgeCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold leading-none tabular-nums ${
                      validationSummary.totalErrors > 0
                        ? 'bg-red-600/80 text-white'
                        : 'bg-amber-600/80 text-white'
                    }`}
                  >
                    {ruleBadgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto tia-scroll">
        <div className="w-full max-w-6xl mx-auto px-3 pb-3 pt-1">
          {section === 'stl' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">
                  SIMATIC S7 Statement List (STL / AWL)
                </span>
                <button
                  type="button"
                  onClick={handleCopySTL}
                  className="min-h-[40px] px-3 rounded-lg bg-[#1d314c] hover:bg-[#253f61] text-sky-200 border border-[#35537a] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy STL'}</span>
                </button>
              </div>
              <pre className="w-full p-3 rounded-lg bg-[#0c1420] border border-[#24364e] font-mono text-xs leading-relaxed text-sky-100 overflow-x-auto tia-scroll select-text">
                {stlCode.split('\n').map((line, idx) => {
                  const isHeader = line.startsWith('NETWORK') || line.startsWith('TITLE');
                  const isComment = line.trim().startsWith('//');
                  const isLabel = /^[A-Z0-9_]+:\s/.test(line.trim());
                  return (
                    <div
                      key={idx}
                      className={
                        isHeader
                          ? 'text-sky-400 font-bold'
                          : isComment
                            ? 'text-slate-500 italic'
                            : isLabel
                              ? 'text-amber-300 font-semibold'
                              : 'text-emerald-200'
                      }
                    >
                      {line || ' '}
                    </div>
                  );
                })}
              </pre>
            </div>
          )}

          {section === 'rules' && (
            <div className="space-y-2.5">
              {/* Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0f1825] border border-[#24364e] p-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  {validationSummary.totalErrors > 0 ? (
                    <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                  ) : validationSummary.totalWarnings > 0 ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-slate-100">
                    Siemens SIMATIC S7 LAD Rule Check
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold tabular-nums">
                  <span
                    className={`px-2 py-0.5 rounded border ${
                      validationSummary.totalErrors > 0
                        ? 'bg-red-950/70 border-red-500/60 text-red-300'
                        : 'bg-emerald-950/50 border-emerald-600/50 text-emerald-300'
                    }`}
                  >
                    {validationSummary.totalErrors} Error{validationSummary.totalErrors === 1 ? '' : 's'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border ${
                      validationSummary.totalWarnings > 0
                        ? 'bg-amber-950/70 border-amber-500/60 text-amber-300'
                        : 'bg-[#162335] border-[#2a3f5c] text-slate-400'
                    }`}
                  >
                    {validationSummary.totalWarnings} Warn
                  </span>
                  {validationSummary.totalInfos > 0 && (
                    <span className="px-2 py-0.5 rounded border bg-sky-950/60 border-sky-500/50 text-sky-300">
                      {validationSummary.totalInfos} Info
                    </span>
                  )}
                </div>
              </div>

              {/* Per-network check cards */}
              <div className="space-y-2">
                {networks.map((net, idx) => {
                  const issues = validationSummary.byNetwork[net.id] ?? [];
                  const errCount = validationSummary.errorCountByNetwork[net.id] ?? 0;
                  const warnCount = validationSummary.warningCountByNetwork[net.id] ?? 0;

                  return (
                    <div
                      key={net.id}
                      className={`rounded-lg border p-2.5 space-y-2 ${
                        errCount > 0
                          ? 'bg-red-950/20 border-red-500/45'
                          : warnCount > 0
                            ? 'bg-amber-950/15 border-amber-500/40'
                            : 'bg-[#101a28] border-[#24364e]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectNetwork?.(net.id)}
                          className="min-w-0 flex items-center gap-2 text-left cursor-pointer hover:underline"
                        >
                          <span className="text-xs font-mono font-bold text-sky-400 shrink-0 tabular-nums">
                            NW {idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-slate-100 truncate">
                            {net.title || `Network ${idx + 1}`}
                          </span>
                        </button>
                        {issues.length === 0 ? (
                          <span className="text-[11px] font-mono font-semibold text-emerald-400 flex items-center gap-1 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Valid LAD</span>
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono font-bold text-slate-300 shrink-0 tabular-nums">
                            {errCount}E · {warnCount}W
                          </span>
                        )}
                      </div>

                      {issues.length > 0 && (
                        <div className="space-y-1.5">
                          {issues.map((v) => {
                            const isErr = v.severity === 'error';
                            const isWarn = v.severity === 'warning';
                            return (
                              <div
                                key={v.id}
                                className={`rounded-md border p-2 text-xs space-y-0.5 ${
                                  isErr
                                    ? 'bg-[#1f1218] border-red-500/50 text-red-100'
                                    : isWarn
                                      ? 'bg-[#1f1a10] border-amber-500/50 text-amber-100'
                                      : 'bg-[#111e2e] border-sky-500/40 text-sky-100'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 font-semibold">
                                    {isErr ? (
                                      <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                                    ) : isWarn ? (
                                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    ) : (
                                      <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                    )}
                                    <span>{v.title}</span>
                                  </div>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold uppercase shrink-0 ${
                                      isErr
                                        ? 'bg-red-600/70 text-white'
                                        : isWarn
                                          ? 'bg-amber-600/70 text-white'
                                          : 'bg-sky-700/70 text-white'
                                    }`}
                                  >
                                    {v.ruleCode} · {v.severity}
                                  </span>
                                </div>
                                <p className="text-[11px] leading-snug opacity-95">
                                  {v.message}
                                </p>
                                <p className="text-[10px] font-mono text-slate-400">
                                  Source: {v.sourceRef}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Official Siemens documentation references */}
              <div className="rounded-lg bg-[#0f1825] border border-[#24364e] p-2.5 text-[10.5px] text-slate-400 space-y-1">
                <div className="font-semibold text-slate-300">Siemens Documentation Basis:</div>
                <div>• TIA Portal Info System V21: Rules for LAD elements, branches & prohibited interconnections</div>
                <div>• SIMATIC S7-1200 System Manual Collection</div>
                <div>• Ladder Logic (LAD) for S7-300 and S7-400 Reference Manual (A5E00706949-01)</div>
              </div>
            </div>
          )}

          {section === 'presets' && (
            <div className="space-y-2">
              <p className="text-xs text-slate-400">
                Load an example SIMATIC S7 program (saved to Undo history):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PRESET_PROGRAMS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onLoadPreset(preset)}
                    className="min-h-[60px] p-3 rounded-lg bg-[#1a2739] hover:bg-[#22344d] border border-[#2f435e] text-left transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-bold text-sky-200">{preset.name}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      {preset.summary}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {section === 'symbols' && (
            <div className="space-y-2">
              <p className="text-xs text-slate-400">
                PLC Tag / Symbol Table (shown below ladder contacts & on I/O rack):
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {COMMON_SYMBOL_ADDRS.map((addr) => (
                  <div
                    key={addr}
                    className="flex items-center gap-1.5 bg-[#101a28] border border-[#263850] rounded-lg px-2 py-1"
                  >
                    <span className="font-mono text-xs font-bold text-sky-300 w-10 shrink-0 tabular-nums">
                      {addr}
                    </span>
                    <input
                      type="text"
                      value={symbols[addr] || ''}
                      onChange={(e) => onUpdateSymbol(addr, e.target.value.toUpperCase())}
                      placeholder="TAG"
                      className="w-full min-h-[36px] bg-transparent text-xs font-mono text-slate-100 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'system' && (
            <div className="space-y-3">
              {/* Scan cycle rate */}
              <div className="space-y-1">
                <span className="text-xs font-medium text-slate-300">PLC OB1 Scan Cycle</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[50, 100, 250].map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => onChangeScanInterval(ms)}
                      className={`min-h-[44px] rounded-lg font-mono text-xs font-semibold border cursor-pointer ${
                        scanIntervalMs === ms
                          ? 'bg-sky-600 text-white border-sky-400'
                          : 'bg-[#1a2739] text-slate-300 border-[#2f435e]'
                      }`}
                    >
                      {ms} ms
                    </button>
                  ))}
                </div>
              </div>

              {/* Schematic Theme */}
              <div className="space-y-1">
                <span className="text-xs font-medium text-slate-300">Ladder Canvas Theme</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeTheme('dark')}
                    className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
                      theme === 'dark'
                        ? 'bg-[#223957] text-sky-200 border-sky-400/70'
                        : 'bg-[#1a2739] text-slate-300 border-[#2f435e]'
                    }`}
                  >
                    <Moon className="w-4 h-4" />
                    <span>TIA Dark</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTheme('light')}
                    className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
                      theme === 'light'
                        ? 'bg-[#223957] text-sky-200 border-sky-400/70'
                        : 'bg-[#1a2739] text-slate-300 border-[#2f435e]'
                    }`}
                  >
                    <Sun className="w-4 h-4" />
                    <span>Light Paper</span>
                  </button>
                </div>
              </div>

              {/* Reset & VIP-only File Import/Export */}
              <div className={`grid grid-cols-1 ${isVip ? 'sm:grid-cols-3' : ''} gap-2`}>
                <button
                  type="button"
                  onClick={onResetIO}
                  className="min-h-[44px] px-3 rounded-lg bg-[#1c2b40] hover:bg-[#253955] text-amber-200 border border-amber-500/40 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset I/O & Memory</span>
                </button>
                {isVip && (
                  <>
                    <button
                      type="button"
                      onClick={onExportJSON}
                      className="min-h-[44px] px-3 rounded-lg bg-[#1c2b40] hover:bg-[#253955] text-slate-100 border border-[#314764] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Export JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[44px] px-3 rounded-lg bg-[#1c2b40] hover:bg-[#253955] text-slate-100 border border-[#314764] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Import JSON</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </>
                )}
              </div>

              {isVip && importError && (
                <p className="text-xs text-red-400 font-medium">{importError}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
