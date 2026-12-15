import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { useI18n } from '../i18n/LanguageContext';
import {
  getPresetCopy,
  getTemplateCopy,
  localizeNetworkTitle,
  translateRuleViolation,
} from '../i18n/translations';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Info,
  Layers,
  Lock,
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
  focusRuleTarget?: { networkId: string; ruleId?: string; seq: number } | null;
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
  onExportAWL: () => void;
  simSpeed: SimSpeed;
  onChangeSimSpeed: (speed: SimSpeed) => void;
  onStepScan: () => void;
  scanCount: number;
  ioHistory: IoHistoryEntry[];
  onClearIoHistory: () => void;
  username: string;
  isBuiltinAdmin?: boolean;
  isVip: boolean;
  vipStatus: VipAccessStatus;
  onOpenUpgrade: (reason?: string) => void;
  onStartTrial: () => void;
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
  focusRuleTarget = null,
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
  onExportAWL,
  simSpeed,
  onChangeSimSpeed,
  onStepScan,
  scanCount,
  ioHistory,
  onClearIoHistory,
  username,
  isBuiltinAdmin,
  isVip,
  vipStatus,
  onOpenUpgrade,
  onStartTrial,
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
  const ruleNetworkRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const ruleItemRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (section !== 'rules' || isMinimized || !focusRuleTarget) return;
    const targetEl =
      (focusRuleTarget.ruleId && ruleItemRefs.current[focusRuleTarget.ruleId]) ||
      ruleNetworkRefs.current[focusRuleTarget.networkId];
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [section, isMinimized, focusRuleTarget]);

  const { t, lang, isRtl } = useI18n();
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;
  const hasVipAccess = vipStatus.effectiveVip || isVip;
  const stlCode = useMemo(() => generateProgramSTL(networks), [networks]);

  const handleCopySTL = async () => {
    if (!hasVipAccess) {
      onOpenUpgrade(t('app.vipStlReason'));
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
      onOpenUpgrade(t('app.vipJsonImportReason'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        setImportError(null);
        onImportJSON(String(reader.result || ''));
      } catch {
        setImportError(t('menu.invalidJson'));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const sectionTitleMap: Record<MenuSection, string> = {
    stl: t('menu.tab.stl'),
    rules: t('menu.tab.rules'),
    templates: t('menu.tab.templates'),
    exports: t('menu.tab.exports'),
    sim: t('menu.tab.simFull'),
    presets: t('menu.tab.presets'),
    symbols: t('menu.tab.symbols'),
    system: t('menu.tab.plc'),
    upgrade: t('menu.tab.upgrade'),
    contact: t('menu.tab.contact'),
    admin: t('menu.tab.admin'),
  };
  const isAdminUser =
    Boolean(isBuiltinAdmin) || ['navid', 'matin'].includes(username.trim().toLowerCase());

  if (isMinimized) {
    return (
      <div className="w-full shrink-0 bg-[#23272C] border-t border-[#3A3F45] select-none">
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-expanded={false}
          aria-label={t('menu.expandAria')}
          className="w-full max-w-6xl mx-auto min-h-[44px] px-3 flex items-center justify-between gap-2 text-xs hover:bg-[#3A3F45]/60 active:bg-[#3A3F45] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-white whitespace-nowrap">{t('menu.title')}</span>
            <span className="text-[11px] font-mono text-[#9AA0A6] truncate">
              {sectionTitleMap[section]}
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
    <div className="w-full shrink-0 bg-[#23272C] border-t border-[#3A3F45] max-h-[56dvh] flex flex-col">
      {/* Quick Menu actions (VIP, Projects) & pinned top-right Minimize (>=44px) */}
      <div className="w-full max-w-6xl mx-auto px-2.5 pt-2 shrink-0 flex items-center justify-between gap-1.5">
        <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSection('upgrade')}
            className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
          >
            <Crown className="w-3.5 h-3.5 shrink-0" />
            <span>
              {vipStatus.source === 'permanent'
                ? t('menu.vipShort')
                : vipStatus.trialActive
                  ? t('menu.trialShort', { days: vipStatus.remainingDays })
                  : t('menu.tab.upgrade')}
            </span>
          </button>
          {onBackToProjects && (
            <button
              type="button"
              onClick={onBackToProjects}
              className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
            >
              <BackIcon className="w-4 h-4 shrink-0" />
              <span>{t('topbar.projects')}</span>
            </button>
          )}
        </div>

        {onToggleMinimize && (
          <button
            type="button"
            onClick={onToggleMinimize}
            aria-expanded={true}
            aria-label={t('menu.minimizeAria')}
            className="shrink-0 min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ChevronDown className="w-4 h-4 text-[#E8EAED] shrink-0" />
            <span>{t('inst.minimize')}</span>
          </button>
        )}
      </div>

      {/* Sub-navigation tabs inside Menu */}
      <div className="w-full max-w-6xl mx-auto px-2.5 pt-1.5 pb-1.5 shrink-0">
        <div className="flex items-center gap-1 bg-[#1F2328] p-1 rounded-lg border border-[#3A3F45] overflow-x-auto tia-scroll">
          {(
            [
              { id: 'upgrade', label: t('menu.tab.upgrade'), icon: Crown, vipLocked: false },
              { id: 'templates', label: t('menu.tab.templates'), icon: Layers, vipLocked: !hasVipAccess },
              { id: 'exports', label: t('menu.tab.exports'), icon: FileText, vipLocked: !hasVipAccess },
              { id: 'sim', label: t('menu.tab.sim'), icon: Activity, vipLocked: !hasVipAccess },
              { id: 'stl', label: t('menu.tab.stl'), icon: Code2, vipLocked: !hasVipAccess },
              {
                id: 'rules',
                label: t('menu.tab.rules'),
                icon:
                  validationSummary.totalErrors > 0 || validationSummary.totalWarnings > 0
                    ? ShieldAlert
                    : ShieldCheck,
                vipLocked: false,
              },
              { id: 'presets', label: t('menu.tab.presets'), icon: FolderOpen, vipLocked: false },
              { id: 'symbols', label: t('menu.tab.symbols'), icon: Tag, vipLocked: false },
              { id: 'system', label: t('menu.tab.plc'), icon: RotateCcw, vipLocked: false },
              { id: 'contact', label: t('menu.tab.contact'), icon: MessageCircle, vipLocked: false },
              ...(isAdminUser
                ? [{ id: 'admin', label: t('menu.tab.admin'), icon: ShieldCheck, vipLocked: false } as const]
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
                    {t('menu.templatesTitle')}
                  </h3>
                  <p className="text-[11px] text-[#9AA0A6]">
                    {t('menu.templatesSubtitle')}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#2A2E33] border border-[#3A3F45] text-[10px] font-mono font-bold text-[#E8EAED] shrink-0 flex items-center gap-1">
                  {!hasVipAccess && <Lock className="w-3 h-3" />}
                  <span>{hasVipAccess ? t('menu.vipShort') : t('menu.lockedBadge')}</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {INDUSTRIAL_TEMPLATES.map((tpl) => {
                  const copy = getTemplateCopy(tpl.id, tpl.name, tpl.summary, lang);
                  const netUnit =
                    tpl.networks.length === 1
                      ? t('projects.networkOne')
                      : t('projects.networkMany');
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        if (!hasVipAccess) {
                          onOpenUpgrade(
                            t('projects.templateLockReasonShort', { name: copy.name })
                          );
                          return;
                        }
                        onCreateProjectFromTemplate(tpl);
                      }}
                      className="min-h-[68px] p-3 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] text-start flex items-start justify-between gap-2.5 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          {!hasVipAccess && <Lock className="w-3.5 h-3.5 text-[#9AA0A6] shrink-0" />}
                          <span className="truncate">{copy.name}</span>
                        </div>
                        <div className="text-[11px] text-[#9AA0A6] leading-snug">
                          {copy.summary}
                        </div>
                        <div className="text-[10px] font-mono text-[#E8EAED]">
                          {tpl.networks.length} {netUnit}
                        </div>
                      </div>
                      <span className="px-2 py-1 rounded bg-[#3A3F45] border border-[#4A5058] text-[10px] font-semibold text-[#E8EAED] shrink-0 flex items-center gap-1">
                        {hasVipAccess ? (
                          <span>{t('menu.openTemplate')}</span>
                        ) : (
                          <>
                            <Lock className="w-3 h-3" />
                            <span>{t('menu.vipShort')}</span>
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {section === 'exports' && (
            <div className="space-y-3.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-white truncate">
                    {t('menu.exportsTitle', { name: projectName })}
                  </h3>
                  <p className="text-[11px] text-[#9AA0A6]">
                    {t('menu.exportsSubtitle')}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#2A2E33] border border-[#3A3F45] text-[10px] font-mono font-bold text-[#E8EAED] shrink-0 flex items-center gap-1">
                  {!hasVipAccess && <Lock className="w-3 h-3" />}
                  <span>{hasVipAccess ? t('menu.vipShort') : t('menu.lockedBadge')}</span>
                </span>
              </div>

              {/* Section 1: SIMATIC Manager OB1 (.awl) — Blue accent */}
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-1.5 px-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-300">
                    {t('menu.exportsSectionOb1')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    hasVipAccess
                      ? onExportAWL()
                      : onOpenUpgrade(t('app.vipAwlReason'))
                  }
                  className="w-full min-h-[60px] px-3.5 py-3 rounded-lg bg-[#23272C] hover:bg-[#2A2F38] border border-blue-500/60 hover:border-blue-400/85 shadow-[0_0_16px_-4px_rgba(59,130,246,0.45)] text-start flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-md bg-blue-500/15 border border-blue-400/35 flex items-center justify-center shrink-0">
                      <FileCode2 className="w-4 h-4 text-blue-400 shrink-0" />
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span className="text-xs font-bold text-white">
                          {t('menu.exportAwlTitle')}
                        </span>
                        <span
                          dir="ltr"
                          className="px-1.5 py-0.5 rounded bg-blue-500/15 border border-blue-400/35 text-[10px] font-mono font-bold text-blue-300 leading-none shrink-0"
                        >
                          .awl
                        </span>
                      </div>
                      <div className="text-[11px] text-[#9AA0A6] leading-snug break-words">
                        {t('menu.exportAwlDesc')}
                      </div>
                    </div>
                  </div>
                  {!hasVipAccess && <Lock className="w-4 h-4 text-blue-300/85 shrink-0" />}
                </button>
              </div>

              {/* Section 2: Project Backup (JSON Export / Import) — Amber/Gold accent */}
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-1.5 px-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    {t('menu.exportsSectionJson')}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      hasVipAccess
                        ? onExportJSON()
                        : onOpenUpgrade(t('app.vipJsonReason'))
                    }
                    className="w-full min-h-[56px] px-3.5 py-2.5 rounded-lg bg-[#23272C] hover:bg-[#2C2F35] border border-amber-500/55 hover:border-amber-400/85 shadow-[0_0_14px_-4px_rgba(245,158,11,0.38)] text-start flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-md bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                        <Download className="w-4 h-4 text-amber-400 shrink-0" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white truncate">
                            {t('menu.exportJsonTitle')}
                          </span>
                          <span
                            dir="ltr"
                            className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-[10px] font-mono font-bold text-amber-300 leading-none shrink-0"
                          >
                            .json
                          </span>
                        </div>
                        <div className="text-[11px] text-[#9AA0A6] truncate">
                          {t('menu.exportJsonDesc')}
                        </div>
                      </div>
                    </div>
                    {!hasVipAccess && <Lock className="w-4 h-4 text-amber-300/85 shrink-0" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!hasVipAccess) {
                        onOpenUpgrade(t('app.vipJsonReason'));
                        return;
                      }
                      fileInputRef.current?.click();
                    }}
                    className="w-full min-h-[56px] px-3.5 py-2.5 rounded-lg bg-[#23272C] hover:bg-[#2C2F35] border border-amber-500/55 hover:border-amber-400/85 shadow-[0_0_14px_-4px_rgba(245,158,11,0.38)] text-start flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-md bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                        <Upload className="w-4 h-4 text-amber-400 shrink-0" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white truncate">
                            {t('menu.importJsonTitle')}
                          </span>
                          <span
                            dir="ltr"
                            className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-[10px] font-mono font-bold text-amber-300 leading-none shrink-0"
                          >
                            .json
                          </span>
                        </div>
                        <div className="text-[11px] text-[#9AA0A6] truncate">
                          {t('menu.importJsonDesc')}
                        </div>
                      </div>
                    </div>
                    {!hasVipAccess && <Lock className="w-4 h-4 text-amber-300/85 shrink-0" />}
                  </button>
                </div>
              </div>

              {/* Section 3: Documents, Image & STL — Neutral styling */}
              <div className="space-y-1.5 pt-2.5 border-t border-[#3A3F45]/80 min-w-0">
                <div className="flex items-center gap-1.5 px-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#9AA0A6]">
                    {t('menu.exportsSectionOther')}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      hasVipAccess
                        ? onExportPDF()
                        : onOpenUpgrade(t('app.vipPdfReason'))
                    }
                    className="w-full min-h-[52px] px-3.5 py-2.5 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] text-start flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-[#E8EAED] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">{t('menu.exportPdfTitle')}</div>
                        <div className="text-[11px] text-[#9AA0A6] truncate">
                          {t('menu.exportPdfDesc')}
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
                        : onOpenUpgrade(t('app.vipPngReason'))
                    }
                    className="w-full min-h-[52px] px-3.5 py-2.5 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] text-start flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ImageIcon className="w-4 h-4 text-[#E8EAED] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">{t('menu.exportPngTitle')}</div>
                        <div className="text-[11px] text-[#9AA0A6] truncate">
                          {t('menu.exportPngDesc')}
                        </div>
                      </div>
                    </div>
                    {!hasVipAccess && <Lock className="w-4 h-4 text-[#9AA0A6] shrink-0" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!hasVipAccess) {
                        onOpenUpgrade(t('app.vipStlReason'));
                        return;
                      }
                      setSection('stl');
                    }}
                    className="w-full min-h-[52px] px-3.5 py-2.5 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] text-start flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Code2 className="w-4 h-4 text-[#E8EAED] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">{t('menu.viewStlTitle')}</div>
                        <div className="text-[11px] text-[#9AA0A6] truncate">
                          {t('menu.viewStlDesc')}
                        </div>
                      </div>
                    </div>
                    {!hasVipAccess && <Lock className="w-4 h-4 text-[#9AA0A6] shrink-0" />}
                  </button>
                </div>
              </div>
            </div>
          )}

          {section === 'sim' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-white">
                    {t('menu.simTitle')}
                  </h3>
                  <p className="text-[11px] text-[#9AA0A6]">
                    {t('menu.simSubtitle')}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#2A2E33] border border-[#3A3F45] text-[10px] font-mono font-bold text-[#E8EAED] shrink-0 flex items-center gap-1">
                  {!hasVipAccess && <Lock className="w-3 h-3" />}
                  <span>{hasVipAccess ? t('menu.vipShort') : t('menu.lockedBadge')}</span>
                </span>
              </div>

              {/* Step-by-step scan + Speed control */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-[#2A2E33] border border-[#3A3F45] p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{t('menu.stepScanTitle')}</span>
                    <span className="font-mono text-[11px] text-[#9AA0A6] tabular-nums">
                      {t('menu.scansCount', { count: scanCount })}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      hasVipAccess
                        ? onStepScan()
                        : onOpenUpgrade(t('app.vipStepReason'))
                    }
                    className="w-full min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {hasVipAccess ? (
                      <StepForward className="w-4 h-4 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 shrink-0 text-[#9AA0A6]" />
                    )}
                    <span>{t('menu.stepScanBtn')}</span>
                  </button>
                </div>

                <div className="rounded-lg bg-[#2A2E33] border border-[#3A3F45] p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{t('menu.simSpeedTitle')}</span>
                    <span dir="ltr" className="font-mono text-[11px] text-[#9AA0A6] tabular-nums">
                      {simSpeed}x
                    </span>
                  </div>
                  <div dir="ltr" className="grid grid-cols-4 gap-1.5">
                    {SIM_SPEEDS.map((speed) => {
                      const isActive = hasVipAccess && simSpeed === speed;
                      return (
                        <button
                          key={speed}
                          type="button"
                          onClick={() =>
                            hasVipAccess
                              ? onChangeSimSpeed(speed)
                              : onOpenUpgrade(t('app.vipSpeedReason'))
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
                    <span>{t('menu.ioHistoryTitle', { count: ioHistory.length })}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      hasVipAccess
                        ? onClearIoHistory()
                        : onOpenUpgrade(t('app.vipHistoryReason'))
                    }
                    className="min-h-[34px] px-2.5 rounded-md bg-[#3A3F45] hover:bg-[#464C54] border border-[#4A5058] text-[11px] font-semibold text-[#E8EAED] flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{t('menu.clear')}</span>
                  </button>
                </div>

                {!hasVipAccess ? (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenUpgrade(t('app.vipHistoryRunReason'))
                    }
                    className="w-full min-h-[56px] px-3 py-2.5 rounded-lg bg-[#1F2328] hover:bg-[#3A3F45]/60 border border-[#3A3F45] text-xs text-[#9AA0A6] text-start flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span>
                      {t('menu.ioHistoryLocked')}
                    </span>
                    <Lock className="w-4 h-4 text-[#E8EAED] shrink-0" />
                  </button>
                ) : ioHistory.length === 0 ? (
                  <div className="rounded-lg bg-[#1F2328] border border-[#3A3F45] px-3 py-2.5 text-[11px] text-[#9AA0A6]">
                    {t('menu.ioHistoryEmpty')}
                  </div>
                ) : (
                  <div dir="ltr" className="max-h-40 overflow-y-auto tia-scroll space-y-1">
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
                            {entry.source === 'step' ? t('app.sourceStep') : t('app.sourceRun')}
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
                  {t('menu.stlHeader')}
                </span>
                <button
                  type="button"
                  onClick={handleCopySTL}
                  className="min-h-[40px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {!hasVipAccess ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>{t('menu.vipRequired')}</span>
                    </>
                  ) : copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-white" />
                      <span>{t('menu.copied')}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>{t('menu.copyStl')}</span>
                    </>
                  )}
                </button>
              </div>
              {!hasVipAccess ? (
                <button
                  type="button"
                  onClick={() => onOpenUpgrade(t('app.vipStlReason'))}
                  className="w-full rounded-lg bg-[#1F2328] hover:bg-[#2A2E33] border border-[#3A3F45] p-4 text-start flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#9AA0A6]" />
                      <span>{t('menu.stlLockedTitle')}</span>
                    </div>
                    <p className="text-[11px] text-[#9AA0A6]">
                      {t('menu.stlLockedDesc')}
                    </p>
                  </div>
                  <span className="px-3 py-1.5 rounded-lg bg-[#3A3F45] border border-[#4A5058] text-xs font-semibold text-white shrink-0">
                    {t('menu.upgradeBtn')}
                  </span>
                </button>
              ) : (
                <pre
                  dir="ltr"
                  className="w-full p-3 rounded-lg bg-[#1F2328] border border-[#3A3F45] font-mono text-xs leading-relaxed text-[#E8EAED] text-left overflow-x-auto tia-scroll"
                >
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
                    {t('menu.rulesHeader')}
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
                    {t('menu.errorsCount', {
                      count: validationSummary.totalErrors,
                      unit:
                        validationSummary.totalErrors === 1
                          ? t('menu.errorOne')
                          : t('menu.errorMany'),
                    })}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border ${
                      validationSummary.totalWarnings > 0
                        ? 'bg-[#3A3F45] border-[#E8EAED] text-white'
                        : 'bg-[#3A3F45] border-[#4A5058] text-[#9AA0A6]'
                    }`}
                  >
                    {t('menu.warnCount', { count: validationSummary.totalWarnings })}
                  </span>
                  {validationSummary.totalInfos > 0 && (
                    <span className="px-2 py-0.5 rounded border bg-[#3A3F45] border-[#4A5058] text-[#E8EAED]">
                      {t('menu.infoCount', { count: validationSummary.totalInfos })}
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

                  const isFocusedNet = focusRuleTarget?.networkId === net.id;

                  return (
                    <div
                      key={net.id}
                      ref={(el) => {
                        ruleNetworkRefs.current[net.id] = el;
                      }}
                      className={`rounded-lg border p-2.5 space-y-2 bg-[#2A2E33] transition-colors ${
                        isFocusedNet
                          ? errCount > 0
                            ? 'border-[#EF4444]/80'
                            : warnCount > 0
                              ? 'border-amber-400/80'
                              : 'border-[#E8EAED]/60'
                          : errCount > 0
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
                          className="min-w-0 flex items-center gap-2 text-start cursor-pointer hover:underline"
                        >
                          <span dir="ltr" className="text-xs font-mono font-bold text-white shrink-0 tabular-nums">
                            NW {idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-[#E8EAED] truncate">
                            {localizeNetworkTitle(net.title, idx + 1, lang)}
                          </span>
                        </button>
                        {issues.length === 0 ? (
                          <span className="px-2 py-0.5 rounded bg-[#3A3F45] border border-[#4A5058] text-[11px] font-mono font-semibold text-[#E8EAED] flex items-center gap-1 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{t('menu.validLad')}</span>
                          </span>
                        ) : (
                          <span dir="ltr" className="px-2 py-0.5 rounded bg-[#3A3F45] border border-[#4A5058] text-[10px] font-mono font-bold text-[#E8EAED] shrink-0 tabular-nums">
                            {errCount}E · {warnCount}W
                          </span>
                        )}
                      </div>

                      {issues.length > 0 && (
                        <div className="space-y-1.5">
                          {issues.map((v) => {
                            const isErr = v.severity === 'error';
                            const isWarn = v.severity === 'warning';
                            const tv = translateRuleViolation(v, lang);
                            const isFocusedRule = focusRuleTarget?.ruleId === v.id;
                            return (
                              <div
                                key={v.id}
                                ref={(el) => {
                                  ruleItemRefs.current[v.id] = el;
                                }}
                                className={`rounded-md border bg-[#1F2328] p-2 text-xs text-[#E8EAED] space-y-0.5 transition-all ${
                                  isFocusedRule
                                    ? isErr
                                      ? 'border-[#EF4444] ring-1 ring-[#EF4444]/65'
                                      : isWarn
                                        ? 'border-amber-400 ring-1 ring-amber-400/65'
                                        : 'border-[#E8EAED]'
                                    : 'border-[#4A5058]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 font-semibold text-white min-w-0">
                                    {isErr ? (
                                      <AlertCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                                    ) : isWarn ? (
                                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    ) : (
                                      <Info className="w-3.5 h-3.5 text-[#9AA0A6] shrink-0" />
                                    )}
                                    <span className="break-words">{tv.title}</span>
                                  </div>
                                  <span
                                    dir="ltr"
                                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold uppercase shrink-0 border ${
                                      isErr
                                        ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-red-200'
                                        : isWarn
                                          ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                                          : 'bg-[#3A3F45] border-[#4A5058] text-white'
                                    }`}
                                  >
                                    {v.ruleCode} · {v.severity}
                                  </span>
                                </div>
                                <p className="text-[11px] leading-snug text-[#E8EAED]">
                                  {tv.message}
                                </p>
                                <p className="text-[10px] font-mono text-[#9AA0A6]">
                                  {t('menu.sourcePrefix', { source: tv.sourceRef })}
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
                <div className="font-semibold text-white">{t('menu.docsTitle')}</div>
                <div>{t('menu.docsLine1')}</div>
                <div>{t('menu.docsLine2')}</div>
                <div>{t('menu.docsLine3')}</div>
              </div>
            </div>
          )}

          {section === 'presets' && (
            <div className="space-y-2">
              <p className="text-xs text-[#9AA0A6]">
                {t('menu.presetsIntro')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PRESET_PROGRAMS.map((preset) => {
                  const copy = getPresetCopy(preset.id, preset.name, preset.summary, lang);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onLoadPreset(preset)}
                      className="min-h-[60px] p-3 rounded-lg bg-[#2A2E33] hover:bg-[#3A3F45] border border-[#3A3F45] text-start transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-bold text-white">{copy.name}</div>
                      <div className="text-[11px] text-[#9AA0A6] mt-0.5 leading-snug">
                        {copy.summary}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {section === 'symbols' && (
            <div className="space-y-2">
              <p className="text-xs text-[#9AA0A6]">
                {t('menu.symbolsIntro')}
              </p>
              <div dir="ltr" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                      placeholder={t('menu.tagPlaceholder')}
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
                <span className="text-xs font-medium text-[#9AA0A6]">{t('menu.scanCycleLabel')}</span>
                <div dir="ltr" className="grid grid-cols-3 gap-1.5">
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
                      {t('menu.msUnit', { ms })}
                    </button>
                  ))}
                </div>
              </div>

              {/* Schematic Theme */}
              <div className="space-y-1">
                <span className="text-xs font-medium text-[#9AA0A6]">{t('menu.canvasThemeLabel')}</span>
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
                    <span>{t('menu.themeDark')}</span>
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
                    <span>{t('menu.themeLight')}</span>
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
                  <span>{t('menu.resetIoBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    hasVipAccess
                      ? onExportJSON()
                      : onOpenUpgrade(t('app.vipJsonReason'))
                  }
                  className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {!hasVipAccess && <Lock className="w-3.5 h-3.5 text-[#9AA0A6]" />}
                  <Download className="w-4 h-4" />
                  <span>{t('menu.exportJsonTitle')}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    hasVipAccess
                      ? fileInputRef.current?.click()
                      : onOpenUpgrade(t('app.vipJsonReason'))
                  }
                  className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {!hasVipAccess && <Lock className="w-3.5 h-3.5 text-[#9AA0A6]" />}
                  <Upload className="w-4 h-4" />
                  <span>{t('menu.importJsonTitle')}</span>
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
                  {t('menu.contactTitle')}
                </h3>
                <p className="text-xs text-[#9AA0A6]">
                  {t('menu.contactSubtitle')}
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
                      <div dir="ltr" className="text-sm font-mono font-bold text-white truncate text-start">
                        @Varaleader
                      </div>
                      <div className="text-[11px] text-[#9AA0A6] truncate">
                        {t('menu.telegramLine', { handle: 't.me/Varaleader' })}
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
                      <div dir="ltr" className="text-sm font-mono font-bold text-white truncate text-start">
                        @mat4815
                      </div>
                      <div className="text-[11px] text-[#9AA0A6] truncate">
                        {t('menu.telegramLine', { handle: 't.me/mat4815' })}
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
                <h3 className="text-xs font-semibold text-white">{t('menu.adminTitle')}</h3>
                <p className="text-xs text-[#9AA0A6]">
                  {t('menu.adminDesc')}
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
                    <div className="text-sm font-bold truncate">{t('menu.adminOpenBtn')}</div>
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
