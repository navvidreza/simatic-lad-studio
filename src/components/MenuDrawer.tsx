import React, { useMemo, useRef, useState } from 'react';
import {
  IoHistoryEntry,
  Network,
  PresetProgram,
  SchematicTheme,
  SimSpeed,
  VipAccessStatus,
} from '../types/plc';
import { generateProgramSTL } from '../engine/stlGenerator';
import type { ProgramValidationSummary } from '../engine/siemensRules';
import { PRESET_PROGRAMS } from '../data/presets';
import { INDUSTRIAL_TEMPLATES } from '../data/templates';
import { ADMIN_PANEL_URL } from '../config';
import { UpgradeScreen } from './UpgradeScreen';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Info,
  Layers,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  StepForward,
  Sun,
  Tag,
  Trash2,
  Upload,
  User,
} from 'lucide-react';

export type MenuSection =
  | 'stl'
  | 'rules'
  | 'templates'
  | 'exports'
  | 'sim'
  | 'presets'
  | 'symbols'
  | 'system'
  | 'upgrade'
  | 'contact'
  | 'admin';

interface MenuDrawerProps {
  projectName: string;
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
  onCreateProjectFromTemplate: (template: PresetProgram) => void;
  onUpdateSymbol: (addr: string, label: string) => void;
  onResetIO: () => void;
  onExportJSON: () => void;
  onImportJSON: (jsonText: string) => void;
  onExportPDF: () => void;
  onExportPNG: () => void;
  simSpeed: SimSpeed;
  onChangeSimSpeed: (speed: SimSpeed) => void;
  onStepScan: () => void;
  scanCount: number;
  ioHistory: IoHistoryEntry[];
  onClearIoHistory: () => void;
  username: string;
  isVip: boolean;
  vipStatus: VipAccessStatus;
  onOpenUpgrade: (reason?: string) => void;
  onStartTrial: () => void;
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

const SIM_SPEEDS: SimSpeed[] = [0.25, 0.5, 1, 2];

export const MenuDrawer: React.FC<MenuDrawerProps> = ({
  projectName,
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
  onCreateProjectFromTemplate,
  onUpdateSymbol,
  onResetIO,
  onExportJSON,
  onImportJSON,
  onExportPDF,
  onExportPNG,
  simSpeed,
  onChangeSimSpeed,
  onStepScan,
  scanCount,
  ioHistory,
  onClearIoHistory,
  username,
  isVip,
  vipStatus,
  onOpenUpgrade,
  onStartTrial,
  onLogout,
  onBackToProjects,
  isMinimized = false,
  onToggleMinimize,
}) => {
  const [internalSection, setInternalSection] = useState<MenuSection>('rules');
  const section = controlledSection ?? internalSection;
  const setSection = (next: MenuSection) => {
    setInternalSection(next);
    onChangeSection?.(next);
  };
  const [copied, setCopied] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hasVipAccess = vipStatus.effectiveVip || isVip;
  const stlCode = useMemo(() => generateProgramSTL(networks), [networks]);

  const handleCopySTL = async () => {
    if (!hasVipAccess) {
      onOpenUpgrade('Viewing & copying STL code is a VIP feature.');
      return;
    }
    try {
      await navigator.clipboard.writeText(stlCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!hasVipAccess) {
      e.target.value = '';
      onOpenUpgrade('JSON project import is a VIP feature.');
      return;
    }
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
    templates: 'Templates',
    exports: 'Exports',
    sim: 'Advanced Sim',
    presets: 'Examples',
    symbols: 'Symbols',
    system: 'PLC',
    upgrade: 'Upgrade to VIP',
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
          <button
            type="button"
            onClick={() => setSection('upgrade')}
            className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
          >
            <Crown className="w-3.5 h-3.5 shrink-0" />
            <span>
              {vipStatus.source === 'permanent'
                ? 'VIP'
                : vipStatus.trialActive
                  ? `Trial ${vipStatus.remainingDays}d`
                  : 'Upgrade to VIP'}
            </span>
          </button>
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
              { id: 'upgrade', label: 'Upgrade to VIP', icon: Crown, vipLocked: false },
              { id: 'templates', label: 'Templates', icon: Layers, vipLocked: !hasVipAccess },
              { id: 'exports', label: 'Exports', icon: FileText, vipLocked: !hasVipAccess },
              { id: 'sim', label: 'Sim', icon: Activity, vipLocked: !hasVipAccess },
              { id: 'stl', label: 'STL View', icon: Code2, vipLocked: !hasVipAccess },
              {
                id: 'rules',
                label: 'Siemens Rules',
                icon:
                  validationSummary.totalErrors > 0 || validationSummary.totalWarnings > 0
                    ? ShieldAlert
                    : ShieldCheck,
                vipLocked: false,
              },
              { id: 'presets', label: 'Examples', icon: FolderOpen, vipLocked: false },
              { id: 'symbols', label: 'Symbols', icon: Tag, vipLocked: false },
              { id: 'system', label: 'PLC', icon: RotateCcw, vipLocked: false },
              { id: 'contact', label: 'Contact Us', icon: MessageCircle, vipLocked: false },
              ...(isAdminUser
                ? [{ id: 'admin', label: 'Admin Panel', icon: ShieldCheck, vipLocked: false } as const]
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
                {item.vipLocked && <Lock className="w-3 h-3 shrink-0 text-[#9AA0A6]" />}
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
          {section === 'upgrade' && (
            <UpgradeScreen
              username={username}
              vipStatus={vipStatus}
              onStartTrial={onStartTrial}
            />
          )}

          {section === 'templates' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-white">
                    Industrial Templates Library
                  </h3>
                  <p className="text-[11px] text-[#9AA0A6]">
                    Tap a ready-made industrial circuit to create a new project from it and open it immediately.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#2A2E33] border border-[#3A3F45] text-[10px] font-mono font-bold text-[#E8EAED] shrink-0 flex items-center gap-1">
                  {!hasVipAccess && <Lock className="w-3 h-3" />}
                  <span>{hasVipAccess ? 'VIP' : 'LOCKED'}</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {INDUSTRIAL_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      if (!hasVipAccess) {
                        onOpenUpgrade(
                          `"${tpl.name}" is a VIP industrial template. Upgrade to VIP or start your 7-day free trial.`
                        );
                        return;
                      }
                      onCreateProjectFromTemplate(tpl);
                    }}
                    className="min-h-[68px] p-3 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] text-left flex items-start justify-between gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        {!hasVipAccess && <Lock className="w-3.5 h-3.5 text-[#9AA0A6] shrink-0" />}
                        <span className="truncate">{tpl.name}</span>
                      </div>
                      <div className="text-[11px] text-[#9AA0A6] leading-snug">
                        {tpl.summary}
                      </div>
                      <div className="text-[10px] font-mono text-[#E8EAED]">
                        {tpl.networks.length} {tpl.networks.length === 1 ? 'network' : 'networks'}
                      </div>
                    </div>
                    <span className="px-2 py-1 rounded bg-[#3A3F45] border border-[#4A5058] text-[10px] font-semibold text-[#E8EAED] shrink-0 flex items-center gap-1">
                      {hasVipAccess ? (
                        <span>Open</span>
                      ) : (
                        <>
                          <Lock className="w-3 h-3" />
                          <span>VIP</span>
                        </>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {section === 'exports' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-white">
                    Project Exports — {projectName}
                  </h3>
                  <p className="text-[11px] text-[#9AA0A6]">
                    Export printable PDF documentation, high-resolution ladder PNG image, STL code, or JSON backup.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#2A2E33] border border-[#3A3F45] text-[10px] font-mono font-bold text-[#E8EAED] shrink-0 flex items-center gap-1">
                  {!hasVipAccess && <Lock className="w-3 h-3" />}
                  <span>{hasVipAccess ? 'VIP' : 'LOCKED'}</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    hasVipAccess
                      ? onExportPDF()
                      : onOpenUpgrade('Exporting printable PDF reports is a VIP feature.')
                  }
                  className="min-h-[52px] px-3.5 py-2.5 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 text-[#E8EAED] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">Export as PDF</div>
                      <div className="text-[11px] text-[#9AA0A6] truncate">
                        Printable report with project name, networks & STL
                      </div>
                    </div>
                  </div>
                  {!hasVipAccess && <Lock className="w-4 h-4 text-[#9AA0A6] shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    hasVipAccess
                      ? onExportPNG()
                      : onOpenUpgrade('Exporting ladder schematic PNG images is a VIP feature.')
                  }
                  className="min-h-[52px] px-3.5 py-2.5 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ImageIcon className="w-4 h-4 text-[#E8EAED] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">Export Ladder Image (PNG)</div>
                      <div className="text-[11px] text-[#9AA0A6] truncate">
                        Download rendered ladder schematic diagram
                      </div>
                    </div>
                  </div>
                  {!hasVipAccess && <Lock className="w-4 h-4 text-[#9AA0A6] shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!hasVipAccess) {
                      onOpenUpgrade('Viewing & copying STL code is a VIP feature.');
                      return;
                    }
                    setSection('stl');
                  }}
                  className="min-h-[52px] px-3.5 py-2.5 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Code2 className="w-4 h-4 text-[#E8EAED] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">View / Copy STL Code</div>
                      <div className="text-[11px] text-[#9AA0A6] truncate">
                        SIMATIC S7 Statement List (AWL) code
                      </div>
                    </div>
                  </div>
                  {!hasVipAccess && <Lock className="w-4 h-4 text-[#9AA0A6] shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    hasVipAccess
                      ? onExportJSON()
                      : onOpenUpgrade('JSON Export & Import is a VIP feature.')
                  }
                  className="min-h-[52px] px-3.5 py-2.5 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Download className="w-4 h-4 text-[#E8EAED] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">Export JSON</div>
                      <div className="text-[11px] text-[#9AA0A6] truncate">
                        Full project snapshot & word values
                      </div>
                    </div>
                  </div>
                  {!hasVipAccess && <Lock className="w-4 h-4 text-[#9AA0A6] shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!hasVipAccess) {
                      onOpenUpgrade('JSON Export & Import is a VIP feature.');
                      return;
                    }
                    fileInputRef.current?.click();
                  }}
                  className="sm:col-span-2 min-h-[52px] px-3.5 py-2.5 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Upload className="w-4 h-4 text-[#E8EAED] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">Import JSON</div>
                      <div className="text-[11px] text-[#9AA0A6] truncate">
                        Load a previously exported .json ladder project
                      </div>
                    </div>
                  </div>
                  {!hasVipAccess && <Lock className="w-4 h-4 text-[#9AA0A6] shrink-0" />}
                </button>
              </div>
            </div>
          )}

          {section === 'sim' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-white">
                    Advanced PLC Simulation
                  </h3>
                  <p className="text-[11px] text-[#9AA0A6]">
                    Single-scan stepping, execution speed multiplier, and timestamped I/O state history.
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#2A2E33] border border-[#3A3F45] text-[10px] font-mono font-bold text-[#E8EAED] shrink-0 flex items-center gap-1">
                  {!hasVipAccess && <Lock className="w-3 h-3" />}
                  <span>{hasVipAccess ? 'VIP' : 'LOCKED'}</span>
                </span>
              </div>

              {/* Step-by-step scan + Speed control */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-[#2A2E33] border border-[#3A3F45] p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">Step-by-Step Scan</span>
                    <span className="font-mono text-[11px] text-[#9AA0A6] tabular-nums">
                      Scans: {scanCount}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      hasVipAccess
                        ? onStepScan()
                        : onOpenUpgrade('Step-by-step scan execution is a VIP simulation feature.')
                    }
                    className="w-full min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {hasVipAccess ? (
                      <StepForward className="w-4 h-4 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 shrink-0 text-[#9AA0A6]" />
                    )}
                    <span>Step (+1 Scan Cycle)</span>
                  </button>
                </div>

                <div className="rounded-lg bg-[#2A2E33] border border-[#3A3F45] p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">Simulation Speed</span>
                    <span className="font-mono text-[11px] text-[#9AA0A6] tabular-nums">
                      {simSpeed}x
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {SIM_SPEEDS.map((speed) => {
                      const isActive = hasVipAccess && simSpeed === speed;
                      return (
                        <button
                          key={speed}
                          type="button"
                          onClick={() =>
                            hasVipAccess
                              ? onChangeSimSpeed(speed)
                              : onOpenUpgrade('Simulation speed control (0.25x – 2x) is a VIP feature.')
                          }
                          className={`min-h-[44px] rounded-lg font-mono text-xs font-semibold border flex items-center justify-center gap-1 cursor-pointer ${
                            isActive
                              ? 'bg-[#22C55E] text-white border-[#22C55E]'
                              : 'bg-[#1F2328] hover:bg-[#3A3F45] text-[#E8EAED] border-[#3A3F45]'
                          }`}
                        >
                          {!hasVipAccess && <Lock className="w-3 h-3 text-[#9AA0A6]" />}
                          <span>{speed}x</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* I/O History Log */}
              <div className="rounded-lg bg-[#2A2E33] border border-[#3A3F45] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    {!hasVipAccess && <Lock className="w-3.5 h-3.5 text-[#9AA0A6]" />}
                    <span>I/O History Log ({ioHistory.length})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      hasVipAccess
                        ? onClearIoHistory()
                        : onOpenUpgrade('The I/O history log is a VIP simulation feature.')
                    }
                    className="min-h-[34px] px-2.5 rounded-md bg-[#3A3F45] hover:bg-[#464C54] border border-[#4A5058] text-[11px] font-semibold text-[#E8EAED] flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                </div>

                {!hasVipAccess ? (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenUpgrade('Timestamped I/O history logging during RUN is a VIP feature.')
                    }
                    className="w-full min-h-[56px] px-3 py-2.5 rounded-lg bg-[#1F2328] hover:bg-[#3A3F45]/60 border border-[#3A3F45] text-xs text-[#9AA0A6] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span>
                      Locked on Free plan — upgrade to VIP or start your 7-day trial to view I/O state changes with timestamps.
                    </span>
                    <Lock className="w-4 h-4 text-[#E8EAED] shrink-0" />
                  </button>
                ) : ioHistory.length === 0 ? (
                  <div className="rounded-lg bg-[#1F2328] border border-[#3A3F45] px-3 py-2.5 text-[11px] text-[#9AA0A6]">
                    No I/O transitions recorded yet. Switch to RUN or press Step (+1 Scan) and toggle inputs to log timestamped I/Q changes.
                  </div>
                ) : (
                  <div className="max-h-40 overflow-y-auto tia-scroll space-y-1">
                    {ioHistory.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-md bg-[#1F2328] border border-[#3A3F45] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[#9AA0A6] shrink-0 tabular-nums">
                            {entry.timeLabel}
                          </span>
                          <span className="font-bold text-white shrink-0">
                            {entry.address}
                          </span>
                          {entry.symbol && (
                            <span className="text-[#9AA0A6] truncate">
                              ({entry.symbol})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] uppercase text-[#9AA0A6]">
                            {entry.source}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              entry.nextValue
                                ? 'bg-[#22C55E] text-white'
                                : 'bg-[#3A3F45] text-[#E8EAED]'
                            }`}
                          >
                            {entry.prevValue ? '1' : '0'} → {entry.nextValue ? '1' : '0'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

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
                  {!hasVipAccess ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>VIP Required</span>
                    </>
                  ) : copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-white" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy STL</span>
                    </>
                  )}
                </button>
              </div>
              {!hasVipAccess ? (
                <button
                  type="button"
                  onClick={() => onOpenUpgrade('Viewing & copying STL code is a VIP feature.')}
                  className="w-full rounded-lg bg-[#1F2328] hover:bg-[#2A2E33] border border-[#3A3F45] p-4 text-left flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#9AA0A6]" />
                      <span>STL Code View & Copy Locked</span>
                    </div>
                    <p className="text-[11px] text-[#9AA0A6]">
                      Tap to open Upgrade to VIP or start your 7-day free trial to inspect and copy full SIMATIC S7 STL/AWL code.
                    </p>
                  </div>
                  <span className="px-3 py-1.5 rounded-lg bg-[#3A3F45] border border-[#4A5058] text-xs font-semibold text-white shrink-0">
                    Upgrade
                  </span>
                </button>
              ) : (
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
              )}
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

              {/* Reset & VIP-locked File Import/Export (never hidden) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={onResetIO}
                  className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset I/O & Memory</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    hasVipAccess
                      ? onExportJSON()
                      : onOpenUpgrade('JSON Export & Import is a VIP feature.')
                  }
                  className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {!hasVipAccess && <Lock className="w-3.5 h-3.5 text-[#9AA0A6]" />}
                  <Download className="w-4 h-4" />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    hasVipAccess
                      ? fileInputRef.current?.click()
                      : onOpenUpgrade('JSON Export & Import is a VIP feature.')
                  }
                  className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {!hasVipAccess && <Lock className="w-3.5 h-3.5 text-[#9AA0A6]" />}
                  <Upload className="w-4 h-4" />
                  <span>Import JSON</span>
                </button>
              </div>

              {hasVipAccess && importError && (
                <p className="text-xs text-[#E8EAED] bg-[#2A2E33] border border-[#4A5058] rounded-lg px-2.5 py-1.5 font-medium">
                  {importError}
                </p>
              )}
            </div>
          )}

          {/* Shared hidden JSON file input used by both Exports and PLC tabs */}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
          />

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
                  e.preventDefault();
                  let popup: Window | null = null;
                  try {
                    popup = window.open(ADMIN_PANEL_URL, '_blank');
                    if (popup) {
                      try {
                        popup.opener = null;
                      } catch {
                        // Ignore cross-origin opener restriction
                      }
                    }
                  } catch {
                    popup = null;
                  }
                  if (!popup) {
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
