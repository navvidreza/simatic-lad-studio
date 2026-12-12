import React, { useMemo, useRef, useState } from 'react';
import { Network, PresetProgram, SchematicTheme } from '../types/plc';
import { generateProgramSTL } from '../engine/stlGenerator';
import type { ProgramValidationSummary } from '../engine/siemensRules';
import { PRESET_PROGRAMS } from '../data/presets';
import { ADMIN_PANEL_URL } from '../config';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Info,
  LogOut,
  MessageCircle,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Moon,
  Tag,
  Upload,
  User,
} from 'lucide-react';

export type MenuSection = 'stl' | 'rules' | 'presets' | 'symbols' | 'system' | 'contact' | 'admin';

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
  isMinimized?: boolean;
  onToggleMinimize?: () => void;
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
  isMinimized = false,
  onToggleMinimize,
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

  const sectionTitleMap: Record<MenuSection, string> = {
    stl: 'STL View',
    rules: 'Siemens Rules',
    presets: 'Examples',
    symbols: 'Symbols',
    system: 'PLC',
    contact: 'Contact Us',
    admin: 'Admin Panel',
  };
  const isAdminUser = ['navid', 'matin'].includes(username.trim().toLowerCase());

  if (isMinimized) {
    return (
      <div className="w-full shrink-0 bg-[#23272C] border-t border-[#3A3F45] select-none">
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-expanded={false}
          aria-label="Expand Menu panel"
          className="w-full max-w-6xl mx-auto min-h-[44px] px-3 flex items-center justify-between gap-2 text-xs hover:bg-[#3A3F45]/60 active:bg-[#3A3F45] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-white whitespace-nowrap">Menu</span>
            <span className="text-[11px] font-mono text-[#9AA0A6] truncate">
              {sectionTitleMap[section]} · {username}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[#E8EAED] font-semibold shrink-0 whitespace-nowrap">
            <ChevronUp className="w-4 h-4 shrink-0" />
            <span>Expand</span>
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="w-full shrink-0 bg-[#23272C] border-t border-[#3A3F45] max-h-[56dvh] flex flex-col">
      {/* Signed-in operator bar with Projects, Log out & pinned top-right Minimize (>=44px) */}
      <div className="w-full max-w-6xl mx-auto px-2.5 pt-2 shrink-0 flex items-center justify-between gap-1.5">
        <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2 min-w-0 px-2.5 py-1.5 min-h-[44px] rounded-lg bg-[#2A2E33] border border-[#3A3F45] shrink-0">
            <User className="w-3.5 h-3.5 text-[#9AA0A6] shrink-0" />
            <span className="text-xs text-[#E8EAED] whitespace-nowrap">
              <span className="font-mono font-semibold text-white">{username}</span>
            </span>
          </div>
          {onBackToProjects && (
            <button
              type="button"
              onClick={onBackToProjects}
              className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Projects</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-[#E8EAED] shrink-0" />
            <span>Log out</span>
          </button>
        </div>

        {onToggleMinimize && (
          <button
            type="button"
            onClick={onToggleMinimize}
            aria-expanded={true}
            aria-label="Minimize Menu panel"
            className="shrink-0 min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ChevronDown className="w-4 h-4 text-[#E8EAED] shrink-0" />
            <span>Minimize</span>
          </button>
        )}
      </div>

      {/* Sub-navigation tabs inside Menu */}
      <div className="w-full max-w-6xl mx-auto px-2.5 pt-1.5 pb-1.5 shrink-0">
        <div className="flex items-center gap-1 bg-[#1F2328] p-1 rounded-lg border border-[#3A3F45] overflow-x-auto tia-scroll">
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
              { id: 'contact', label: 'Contact Us', icon: MessageCircle },
              ...(isAdminUser
                ? [{ id: 'admin', label: 'Admin Panel', icon: ShieldCheck } as const]
                : []),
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
                className={`min-h-[44px] flex-1 min-w-fit px-2.5 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                  active
                    ? 'bg-[#3A3F45] text-white border-[#E8EAED]/50'
                    : 'bg-transparent text-[#9AA0A6] hover:text-[#E8EAED] border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
                {item.id === 'rules' && ruleBadgeCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold leading-none tabular-nums bg-[#23272C] border border-[#4A5058] text-white">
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
                <span className="text-xs font-semibold text-white">
                  SIMATIC S7 Statement List (STL / AWL)
                </span>
                <button
                  type="button"
                  onClick={handleCopySTL}
                  className="min-h-[40px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-white" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy STL'}</span>
                </button>
              </div>
              <pre className="w-full p-3 rounded-lg bg-[#1F2328] border border-[#3A3F45] font-mono text-xs leading-relaxed text-[#E8EAED] overflow-x-auto tia-scroll select-text">
                {stlCode.split('\n').map((line, idx) => {
                  const isHeader = line.startsWith('NETWORK') || line.startsWith('TITLE');
                  const isComment = line.trim().startsWith('//');
                  const isLabel = /^[A-Z0-9_]+:\s/.test(line.trim());
                  return (
                    <div
                      key={idx}
                      className={
                        isHeader
                          ? 'text-white font-bold'
                          : isComment
                            ? 'text-[#9AA0A6] italic'
                            : isLabel
                              ? 'text-white font-semibold'
                              : 'text-[#E8EAED]'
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
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#2A2E33] border border-[#3A3F45] p-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  {validationSummary.totalErrors > 0 ? (
                    <ShieldAlert className="w-4 h-4 text-[#E8EAED] shrink-0" />
                  ) : validationSummary.totalWarnings > 0 ? (
                    <AlertTriangle className="w-4 h-4 text-[#E8EAED] shrink-0" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-[#E8EAED] shrink-0" />
                  )}
                  <span className="text-xs font-bold text-white">
                    Siemens SIMATIC S7 LAD Rule Check
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold tabular-nums">
                  <span
                    className={`px-2 py-0.5 rounded border ${
                      validationSummary.totalErrors > 0
                        ? 'bg-[#3A3F45] border-[#E8EAED] text-white'
                        : 'bg-[#3A3F45] border-[#4A5058] text-[#E8EAED]'
                    }`}
                  >
                    {validationSummary.totalErrors} Error{validationSummary.totalErrors === 1 ? '' : 's'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border ${
                      validationSummary.totalWarnings > 0
                        ? 'bg-[#3A3F45] border-[#E8EAED] text-white'
                        : 'bg-[#3A3F45] border-[#4A5058] text-[#9AA0A6]'
                    }`}
                  >
                    {validationSummary.totalWarnings} Warn
                  </span>
                  {validationSummary.totalInfos > 0 && (
                    <span className="px-2 py-0.5 rounded border bg-[#3A3F45] border-[#4A5058] text-[#E8EAED]">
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
                      className={`rounded-lg border p-2.5 space-y-2 bg-[#2A2E33] ${
                        errCount > 0
                          ? 'border-[#E8EAED]/60'
                          : warnCount > 0
                            ? 'border-[#5A6068]'
                            : 'border-[#3A3F45]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectNetwork?.(net.id)}
                          className="min-w-0 flex items-center gap-2 text-left cursor-pointer hover:underline"
                        >
                          <span className="text-xs font-mono font-bold text-white shrink-0 tabular-nums">
                            NW {idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-[#E8EAED] truncate">
                            {net.title || `Network ${idx + 1}`}
                          </span>
                        </button>
                        {issues.length === 0 ? (
                          <span className="px-2 py-0.5 rounded bg-[#3A3F45] border border-[#4A5058] text-[11px] font-mono font-semibold text-[#E8EAED] flex items-center gap-1 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Valid LAD</span>
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-[#3A3F45] border border-[#4A5058] text-[10px] font-mono font-bold text-[#E8EAED] shrink-0 tabular-nums">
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
                                className="rounded-md border border-[#4A5058] bg-[#1F2328] p-2 text-xs text-[#E8EAED] space-y-0.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 font-semibold text-white">
                                    {isErr ? (
                                      <AlertCircle className="w-3.5 h-3.5 text-[#E8EAED] shrink-0" />
                                    ) : isWarn ? (
                                      <AlertTriangle className="w-3.5 h-3.5 text-[#E8EAED] shrink-0" />
                                    ) : (
                                      <Info className="w-3.5 h-3.5 text-[#9AA0A6] shrink-0" />
                                    )}
                                    <span>{v.title}</span>
                                  </div>
                                  <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold uppercase shrink-0 bg-[#3A3F45] border border-[#4A5058] text-white">
                                    {v.ruleCode} · {v.severity}
                                  </span>
                                </div>
                                <p className="text-[11px] leading-snug text-[#E8EAED]">
                                  {v.message}
                                </p>
                                <p className="text-[10px] font-mono text-[#9AA0A6]">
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
              <div className="rounded-lg bg-[#2A2E33] border border-[#3A3F45] p-2.5 text-[10.5px] text-[#9AA0A6] space-y-1">
                <div className="font-semibold text-white">Siemens Documentation Basis:</div>
                <div>• TIA Portal Info System V21: Rules for LAD elements, branches & prohibited interconnections</div>
                <div>• SIMATIC S7-1200 System Manual Collection</div>
                <div>• Ladder Logic (LAD) for S7-300 and S7-400 Reference Manual (A5E00706949-01)</div>
              </div>
            </div>
          )}

          {section === 'presets' && (
            <div className="space-y-2">
              <p className="text-xs text-[#9AA0A6]">
                Load an example SIMATIC S7 program (saved to Undo history):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PRESET_PROGRAMS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onLoadPreset(preset)}
                    className="min-h-[60px] p-3 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] text-left transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-bold text-white">{preset.name}</div>
                    <div className="text-[11px] text-[#9AA0A6] mt-0.5 leading-snug">
                      {preset.summary}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {section === 'symbols' && (
            <div className="space-y-2">
              <p className="text-xs text-[#9AA0A6]">
                PLC Tag / Symbol Table (shown below ladder contacts & on I/O rack):
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {COMMON_SYMBOL_ADDRS.map((addr) => (
                  <div
                    key={addr}
                    className="flex items-center gap-1.5 bg-[#2A2E33] border border-[#3A3F45] rounded-lg px-2 py-1"
                  >
                    <span className="font-mono text-xs font-bold text-white w-10 shrink-0 tabular-nums">
                      {addr}
                    </span>
                    <input
                      type="text"
                      value={symbols[addr] || ''}
                      onChange={(e) => onUpdateSymbol(addr, e.target.value.toUpperCase())}
                      placeholder="TAG"
                      className="w-full min-h-[36px] bg-transparent text-xs font-mono text-[#E8EAED] placeholder:text-[#9AA0A6] focus:outline-none"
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
                <span className="text-xs font-medium text-[#9AA0A6]">PLC OB1 Scan Cycle</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[50, 100, 250].map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => onChangeScanInterval(ms)}
                      className={`min-h-[44px] rounded-lg font-mono text-xs font-semibold border cursor-pointer ${
                        scanIntervalMs === ms
                          ? 'bg-[#3A3F45] text-white border-[#E8EAED]'
                          : 'bg-[#2A2E33] hover:bg-[#3A3F45] text-[#9AA0A6] border-[#3A3F45]'
                      }`}
                    >
                      {ms} ms
                    </button>
                  ))}
                </div>
              </div>

              {/* Schematic Theme */}
              <div className="space-y-1">
                <span className="text-xs font-medium text-[#9AA0A6]">Ladder Canvas Theme</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeTheme('dark')}
                    className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
                      theme === 'dark'
                        ? 'bg-[#3A3F45] text-white border-[#E8EAED]'
                        : 'bg-[#2A2E33] hover:bg-[#3A3F45] text-[#9AA0A6] border-[#3A3F45]'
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
                        ? 'bg-[#3A3F45] text-white border-[#E8EAED]'
                        : 'bg-[#2A2E33] hover:bg-[#3A3F45] text-[#9AA0A6] border-[#3A3F45]'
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
                  className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset I/O & Memory</span>
                </button>
                {isVip && (
                  <>
                    <button
                      type="button"
                      onClick={onExportJSON}
                      className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Export JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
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
                <p className="text-xs text-[#E8EAED] bg-[#2A2E33] border border-[#4A5058] rounded-lg px-2.5 py-1.5 font-medium">
                  {importError}
                </p>
              )}
            </div>
          )}

          {section === 'contact' && (
            <div className="space-y-3">
              <div className="space-y-0.5">
                <h3 className="text-xs font-semibold text-white">
                  Contact Us
                </h3>
                <p className="text-xs text-[#9AA0A6]">
                  Reach out on Telegram by tapping a contact below.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <a
                  href="https://t.me/Varaleader"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[56px] p-3 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#3A3F45] border border-[#4A5058] flex items-center justify-center text-[#E8EAED] shrink-0">
                      <Send className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-mono font-bold text-white truncate">
                        @Varaleader
                      </div>
                      <div className="text-[11px] text-[#9AA0A6] truncate">
                        Telegram · t.me/Varaleader
                      </div>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                </a>

                <a
                  href="https://t.me/mat4815"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[56px] p-3 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#3A3F45] border border-[#4A5058] flex items-center justify-center text-[#E8EAED] shrink-0">
                      <Send className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-mono font-bold text-white truncate">
                        @mat4815
                      </div>
                      <div className="text-[11px] text-[#9AA0A6] truncate">
                        Telegram · t.me/mat4815
                      </div>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                </a>
              </div>
            </div>
          )}
          {section === 'admin' && isAdminUser && (
            <div className="space-y-3">
              <div className="space-y-0.5">
                <h3 className="text-xs font-semibold text-white">پنل مدیریت</h3>
                <p className="text-xs text-[#9AA0A6]">
                  تایید و مدیریت حساب‌های ثبت‌نام‌شده — فقط نوید و متین. پنل به همان API سرور وصل است؛
                  ثبت‌نام‌های در انتظار، تایید، رد، تعلیق، VIP و تمدید از آنجا انجام می‌شود.
                </p>
              </div>
              <a
                href={ADMIN_PANEL_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  // Open in a new tab/window; fall back to same-window
                  // navigation only if window.open is blocked (APK WebView).
                  // Note: passing 'noopener' in windowFeatures makes
                  // window.open return null even on success, so clear
                  // opener manually instead.
                  e.preventDefault();
                  try {
                    const popup = window.open(ADMIN_PANEL_URL, '_blank');
                    if (popup) {
                      popup.opener = null;
                    } else {
                      window.location.href = ADMIN_PANEL_URL;
                    }
                  } catch {
                    window.location.href = ADMIN_PANEL_URL;
                  }
                }}
                className="min-h-[56px] p-3 rounded-lg bg-[#22C55E] hover:bg-[#1eb356] text-white flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ShieldCheck className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">باز کردن پنل مدیریت</div>
                    <div className="text-[11px] opacity-90 truncate" dir="ltr">
                      {ADMIN_PANEL_URL}
                    </div>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 shrink-0" />
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
