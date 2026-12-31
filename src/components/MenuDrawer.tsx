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
import { UpgradeScreen } from './UpgradeScreen';
import { EXPORTS_HELP, HelpButton } from './HelpSheet';
import { useI18n } from '../i18n/LanguageContext';
import type { AiConstraints } from '../engine/aiConstraints';
import { VaraAiChat } from './VaraAiChat';
import { saveTextFile } from '../utils/saveExportFile';
import sampleAll74JsonText from '../data/simatic-all-74-pieces.json?raw';
import { HmiPanel } from '../hmi/HmiPanel';
import type { HmiProject } from '../hmi/hmiTypes';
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
  BookOpen,
  Check,
  CheckCircle2,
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
  Moon,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  StepForward,
  Sun,
  Tag,
  Trash2,
  Upload,
  X,
  ChevronLeft,
  ChevronRight,
  CircuitBoard,
  Gauge,
  Sparkles,
} from 'lucide-react';

export type MenuSection =
  | 'ai'
  | 'stl'
  | 'rules'
  | 'templates'
  | 'exports'
  | 'sim'
  | 'presets'
  | 'symbols'
  | 'system'
  | 'hmi'
  | 'upgrade';

interface MenuDrawerProps {
  projectId: string;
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
  onExportTIA: (kind: 'stl' | 'scl' | 'lad') => void;
  /** HMI operator panel (VIP section in the drawer). */
  hmiProject: HmiProject;
  onChangeHmiProject: (h: HmiProject) => void;
  hmiTagValues: Record<string, number | boolean>;
  onHmiTagWrite: (tag: string, value: number | boolean) => void;
  isRunning: boolean;
  simSpeed: SimSpeed;
  onChangeSimSpeed: (speed: SimSpeed) => void;
  onStepScan: () => void;
  scanCount: number;
  ioHistory: IoHistoryEntry[];
  onClearIoHistory: () => void;
  username: string;
  isVip: boolean;
  /** Permanent VIP/admin only (free + trial locked out of Vara AI). */
  canUseAi: boolean;
  vipStatus: VipAccessStatus;
  onOpenUpgrade: (reason?: string) => void;
  onStartTrial: () => void;
  /** Server check (GET /api/entitlement) run before the STL copy export. */
  onVerifyVipExport: () => Promise<'ok' | 'denied' | 'offline'>;
  onAiCircuit: (prompt: string, constraints?: AiConstraints, context?: any, requestId?: string) => Promise<{ ok: boolean; error?: string; circuit?: any; explanation?: string; scenario?: string; suggestions?: string[]; warnings?: string[]; ledgerUpdates?: Array<{ id: string; status: string }>; escalated?: boolean; answer?: string; provider?: string; requestHash?: string; remaining?: number | null; limit?: number | null; unlimited?: boolean }>;
  onAiFeedback?: (payload: any) => Promise<{ ok: boolean; verified?: boolean }>;
  onLoadAiVersion: (circuit: any) => void;
  onBackToProjects?: () => void;
  /** ESP32 lives at the very bottom of the drawer (VIP-gated by parent). */
  onOpenHardware?: () => void;
  hardwareLocked?: boolean;
  /** 'drawer' = side option list; 'sheet' = selected section bottom sheet. */
  view: 'drawer' | 'sheet';
  onClose: () => void;
  /** Selecting an option in the drawer: parent closes drawer, opens sheet. */
  onOpenSection: (section: MenuSection) => void;
}

const COMMON_SYMBOL_ADDRS = [
  'I0.0', 'I0.1', 'I0.2', 'I0.3', 'I0.4', 'I0.5', 'I0.6', 'I0.7',
  'Q0.0', 'Q0.1', 'Q0.2', 'Q0.3', 'Q0.4', 'Q0.5', 'Q0.6', 'Q0.7',
  'M0.0', 'M0.1', 'M0.2', 'M0.3', 'T0', 'T1', 'T2', 'C0', 'C1', 'C2',
  'MW0', 'MW2', 'MW4', 'MW6',
];

const SIM_SPEEDS: SimSpeed[] = [0.25, 0.5, 1, 2];

export const MenuDrawer: React.FC<MenuDrawerProps> = ({
  projectId,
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
  onExportTIA,
  hmiProject,
  onChangeHmiProject,
  hmiTagValues,
  onHmiTagWrite,
  isRunning,
  simSpeed,
  onChangeSimSpeed,
  onStepScan,
  scanCount,
  ioHistory,
  onClearIoHistory,
  username,
  isVip,
  canUseAi,
  vipStatus,
  onOpenUpgrade,
  onStartTrial,
  onVerifyVipExport,
  onAiCircuit,
  onAiFeedback,
  onLoadAiVersion,
  onBackToProjects,
  onOpenHardware,
  hardwareLocked,
  view,
  onClose,
  onOpenSection,
}) => {
  const [internalSection, setInternalSection] = useState<MenuSection>('rules');
  const section = controlledSection ?? internalSection;
  const setSection = (next: MenuSection) => {
    setInternalSection(next);
    onChangeSection?.(next);
  };
  const [copied, setCopied] = useState(false);
  const [sampleDownloadError, setSampleDownloadError] = useState<string | null>(null);
  const [tiaChooserOpen, setTiaChooserOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sheetDragY, setSheetDragY] = useState(0);
  const sheetDragStartRef = useRef<number | null>(null);
  const handleSheetDragStart = (clientY: number) => {
    sheetDragStartRef.current = clientY;
  };
  const handleSheetDragMove = (clientY: number) => {
    if (sheetDragStartRef.current === null) return;
    setSheetDragY(Math.max(0, clientY - sheetDragStartRef.current));
  };
  const handleSheetDragEnd = () => {
    if (sheetDragStartRef.current === null) return;
    sheetDragStartRef.current = null;
    if (sheetDragY > 80) onClose();
    setSheetDragY(0);
  };
  const ruleNetworkRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const ruleItemRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (section !== 'rules' || view !== 'sheet' || !focusRuleTarget) return;
    const targetEl =
      (focusRuleTarget.ruleId && ruleItemRefs.current[focusRuleTarget.ruleId]) ||
      ruleNetworkRefs.current[focusRuleTarget.networkId];
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [section, view, focusRuleTarget]);

  const { t, lang, isRtl } = useI18n();
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;
  const hasVipAccess = vipStatus.effectiveVip || isVip;
  const stlCode = useMemo(() => generateProgramSTL(networks), [networks]);

  const handleCopySTL = async () => {
    if (!hasVipAccess) {
      onOpenUpgrade(t('app.vipStlReason'));
      return;
    }
    // Server-verified like every VIP export: local state is display only.
    const gate = await onVerifyVipExport();
    if (gate === 'offline') {
      onOpenUpgrade(t('app.exportOfflineVerify'));
      return;
    }
    if (gate !== 'ok') {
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

  const handleDownloadSample74 = async () => {
    if (!hasVipAccess) {
      onOpenUpgrade(t('app.vipJsonReason'));
      return;
    }
    // Server-verified like every VIP export: local state is display only.
    const gate = await onVerifyVipExport();
    if (gate === 'offline') {
      onOpenUpgrade(t('app.exportOfflineVerify'));
      return;
    }
    if (gate !== 'ok') {
      onOpenUpgrade(t('app.vipJsonReason'));
      return;
    }
    try {
      setSampleDownloadError(null);
      await saveTextFile({
        filename: 'simatic-all-74-pieces.json',
        content: sampleAll74JsonText,
        mimeType: 'application/json',
        shareTitle: 'simatic-all-74-pieces.json',
        shareText: 'simatic-all-74-pieces.json',
      });
    } catch {
      setSampleDownloadError(t('menu.exportSample74Failed'));
    }
  };

  const sectionTitleMap: Record<MenuSection, string> = {
    ai: t('menu.tab.ai'),
    stl: t('menu.tab.stl'),
    rules: t('menu.tab.rules'),
    templates: t('menu.tab.templates'),
    exports: t('menu.tab.exports'),
    sim: t('menu.tab.simFull'),
    presets: t('menu.tab.presets'),
    symbols: t('menu.tab.symbols'),
    system: t('menu.tab.plc'),
    hmi: t('menu.tab.hmi'),
    upgrade: t('menu.tab.upgrade'),
  };

  const menuOptions = (
    [
      { id: 'ai', label: t('menu.tab.ai'), icon: Sparkles, vipLocked: !canUseAi },
      { id: 'exports', label: t('menu.tab.exports'), icon: FileText, vipLocked: !hasVipAccess },
      {
        id: 'rules',
        label: t('menu.tab.rules'),
        icon:
          validationSummary.totalErrors > 0 || validationSummary.totalWarnings > 0
            ? ShieldAlert
            : ShieldCheck,
        vipLocked: false,
      },
      { id: 'templates', label: t('menu.tab.templates'), icon: Layers, vipLocked: !hasVipAccess },
      { id: 'sim', label: t('menu.tab.sim'), icon: Activity, vipLocked: !hasVipAccess },
      { id: 'stl', label: t('menu.tab.stl'), icon: Code2, vipLocked: !hasVipAccess },
      { id: 'presets', label: t('menu.tab.presets'), icon: FolderOpen, vipLocked: false },
      { id: 'symbols', label: t('menu.tab.symbols'), icon: Tag, vipLocked: false },
      { id: 'system', label: t('menu.tab.plc'), icon: RotateCcw, vipLocked: false },
      { id: 'hmi', label: t('menu.tab.hmi'), icon: Gauge, vipLocked: !hasVipAccess },
      { id: 'upgrade', label: t('menu.tab.upgrade'), icon: Crown, vipLocked: false },
    ] as const
  );
  const ForwardIcon = isRtl ? ChevronLeft : ChevronRight;

  if (view === 'drawer') {
    return (
      <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label={t('menu.title')}>
        <button
          type="button"
          aria-label={t('menu.minimizeAria')}
          onClick={onClose}
          className="menu-backdrop-animate absolute inset-0 w-full h-full bg-black/55 cursor-pointer"
        />
        <aside
          className={`menu-drawer-animate absolute top-0 bottom-0 left-0 border-r w-[min(320px,85vw)] bg-[#19212C] border-[#2B3644] shadow-2xl flex flex-col pt-safe pb-safe`}
        >
          <div className="shrink-0 px-3 pt-3 pb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-white">{t('menu.title')}</span>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('menu.minimizeAria')}
              className="min-h-[44px] min-w-[44px] rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <nav className="flex-1 min-h-0 overflow-y-auto tia-scroll px-2 pb-2 space-y-1">
            {menuOptions.map((item) => {
              const Icon = item.icon;
              const ruleBadgeCount =
                item.id === 'rules'
                  ? validationSummary.totalErrors + validationSummary.totalWarnings
                  : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'ai' && !canUseAi) {
                      onOpenUpgrade(t('vip.aiLockReason'));
                      return;
                    }
                    if (item.id === 'hmi' && !hasVipAccess) {
                      onOpenUpgrade(t('app.vipHmiReason'));
                      return;
                    }
                    onOpenSection(item.id);
                  }}
                  className="w-full min-h-[52px] px-3 rounded-lg bg-[#1E2733] hover:bg-[#2B3644] active:bg-[#2B3644] border border-[#2B3644] text-start flex items-center gap-3 cursor-pointer transition-colors"
                >
                  <Icon className="w-5 h-5 shrink-0 text-[#E8EAED]" />
                  <span className="flex-1 min-w-0 text-sm font-semibold text-white truncate">
                    {item.id === 'upgrade'
                      ? vipStatus.source === 'permanent'
                        ? t('menu.vipShort')
                        : vipStatus.trialActive
                          ? t('menu.trialShort', { days: vipStatus.remainingDays })
                          : item.label
                      : item.label}
                  </span>
                  {item.vipLocked && <Lock className="w-3.5 h-3.5 shrink-0 text-[#A7B0BC]" />}
                  {item.id === 'rules' && ruleBadgeCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold leading-none tabular-nums bg-[#19212C] border border-[#3D4C5E] text-white">
                      {ruleBadgeCount}
                    </span>
                  )}
                  <ForwardIcon className="w-4 h-4 shrink-0 text-[#A7B0BC]" />
                </button>
              );
            })}
          </nav>
          {onOpenHardware && (
            <div className="shrink-0 px-2 pb-1 pt-1 border-t border-[#2B3644]">
              <button
                type="button"
                onClick={onOpenHardware}
                className="w-full min-h-[52px] px-3 rounded-lg bg-[#1E2733] hover:bg-[#2B3644] active:bg-[#2B3644] border border-[#2B3644] text-start flex items-center gap-3 cursor-pointer transition-colors"
              >
                <CircuitBoard className="w-5 h-5 shrink-0 text-[#E8EAED]" />
                <span className="flex-1 min-w-0 text-sm font-semibold text-white truncate">{t('nav.hardware')}</span>
                {hardwareLocked && <Lock className="w-3.5 h-3.5 shrink-0 text-[#A7B0BC]" />}
                <ForwardIcon className="w-4 h-4 shrink-0 text-[#A7B0BC]" />
              </button>
            </div>
          )}
          {onBackToProjects && (
            <div className="shrink-0 px-2 pb-3 pt-1">
              <button
                type="button"
                onClick={onBackToProjects}
                className="w-full min-h-[52px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-sm font-semibold flex items-center gap-3 cursor-pointer transition-colors"
              >
                <BackIcon className="w-5 h-5 shrink-0" />
                <span>{t('topbar.projects')}</span>
              </button>
            </div>
          )}
        </aside>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label={sectionTitleMap[section]}>
      <button
        type="button"
        aria-label={t('menu.minimizeAria')}
        onClick={onClose}
        className="menu-backdrop-animate absolute inset-0 w-full h-full bg-black/55 cursor-pointer"
      />
      <div
        className={`menu-sheet-animate absolute inset-x-0 bottom-0 mx-auto w-full max-w-6xl bg-[#19212C] border-t border-[#2B3644] rounded-t-2xl shadow-2xl flex flex-col pb-safe ${section === 'ai' ? 'h-[92dvh]' : 'max-h-[78dvh]'}`}
        style={
          sheetDragY > 0
            ? { transform: `translateY(${sheetDragY}px)`, transition: 'none' }
            : undefined
        }
      >
        <div
          className="shrink-0 px-3 pt-2 pb-1.5 cursor-grab active:cursor-grabbing touch-none select-none"
          onPointerDown={(e) => handleSheetDragStart(e.clientY)}
          onPointerMove={(e) => handleSheetDragMove(e.clientY)}
          onPointerUp={handleSheetDragEnd}
          onPointerCancel={handleSheetDragEnd}
        >
          <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-[#3D4C5E]" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-white truncate">{sectionTitleMap[section]}</span>
            <button
              type="button"
              onClick={onClose}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label={t('menu.minimizeAria')}
              className="shrink-0 min-h-[44px] min-w-[44px] rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      {/* Scrollable body */}
      {section === 'ai' ? (
        <VaraAiChat key={username + ':' + projectId} username={username} projectId={projectId} canUseAi={canUseAi} onLocked={() => onOpenUpgrade(t('vip.aiLockReason'))} onAiCircuit={onAiCircuit} onAiFeedback={onAiFeedback} onLoadCircuit={onLoadAiVersion} onOpenEditor={onClose} />
      ) : (
      <div className="flex-1 overflow-y-auto tia-scroll">
        <div className="w-full max-w-6xl mx-auto px-3 pb-3 pt-1">
          {section === 'hmi' && (
            hasVipAccess ? (
              <HmiPanel
                lang={lang}
                hmi={hmiProject}
                onChange={onChangeHmiProject}
                tagValues={hmiTagValues}
                onTagWrite={onHmiTagWrite}
                isRunning={isRunning}
                networks={networks}
                symbols={symbols}
              />
            ) : (
              <p className="text-xs text-[#A7B0BC]">{t('app.vipHmiReason')}</p>
            )
          )}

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
                  <p className="text-[11px] text-[#A7B0BC]">
                    {t('menu.templatesSubtitle')}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <HelpButton lang={lang} content={EXPORTS_HELP} compact />
                  <span className="px-2 py-0.5 rounded bg-[#1E2733] border border-[#2B3644] text-[10px] font-mono font-bold text-[#E8EAED] shrink-0 flex items-center gap-1">
                    {!hasVipAccess && <Lock className="w-3 h-3" />}
                    <span>{hasVipAccess ? t('menu.vipShort') : t('menu.lockedBadge')}</span>
                  </span>
                </div>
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
                      className="min-h-[68px] p-3 rounded-lg bg-[#1E2733] hover:bg-[#2B3644] border border-[#2B3644] text-start flex items-start justify-between gap-2.5 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          {!hasVipAccess && <Lock className="w-3.5 h-3.5 text-[#A7B0BC] shrink-0" />}
                          <span className="truncate">{copy.name}</span>
                        </div>
                        <div className="text-[11px] text-[#A7B0BC] leading-snug">
                          {copy.summary}
                        </div>
                        <div className="text-[10px] font-mono text-[#E8EAED]">
                          {tpl.networks.length} {netUnit}
                        </div>
                      </div>
                      <span className="px-2 py-1 rounded bg-[#2B3644] border border-[#3D4C5E] text-[10px] font-semibold text-[#E8EAED] shrink-0 flex items-center gap-1">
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
                  <p className="text-[11px] text-[#A7B0BC]">
                    {t('menu.exportsSubtitle')}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#1E2733] border border-[#2B3644] text-[10px] font-mono font-bold text-[#E8EAED] shrink-0 flex items-center gap-1">
                  {!hasVipAccess && <Lock className="w-3 h-3" />}
                  <span>{hasVipAccess ? t('menu.vipShort') : t('menu.lockedBadge')}</span>
                </span>
              </div>

              <a
                href="https://varaholding.ir/app#tutorials"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[60px] px-3.5 py-3 rounded-lg bg-[#19212C] hover:bg-[#212B38] border border-cyan-500/60 hover:border-cyan-400/85 shadow-[0_0_16px_-4px_rgba(6,182,212,0.45)] text-start flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-md bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shrink-0">
                    <BookOpen className="w-4 h-4 text-cyan-400 shrink-0" />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-bold text-white">{t('menu.exportsGuideTitle')}</div>
                    <div className="text-[11px] text-[#A7B0BC] leading-snug break-words">{t('menu.exportsGuideDesc')}</div>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 text-cyan-300/85 shrink-0" />
              </a>

              {hasVipAccess && importError && (
                <p className="text-xs text-[#E8EAED] bg-[#1E2733] border border-[#3D4C5E] rounded-lg px-2.5 py-1.5 font-medium">
                  {importError}
                </p>
              )}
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
                  className="w-full min-h-[60px] px-3.5 py-3 rounded-lg bg-[#19212C] hover:bg-[#212B38] border border-blue-500/60 hover:border-blue-400/85 shadow-[0_0_16px_-4px_rgba(59,130,246,0.45)] text-start flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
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
                      <div className="text-[11px] text-[#A7B0BC] leading-snug break-words">
                        {t('menu.exportAwlDesc')}
                      </div>
                    </div>
                  </div>
                  {!hasVipAccess && <Lock className="w-4 h-4 text-blue-300/85 shrink-0" />}
                </button>
              </div>

              <p className="text-[11px] leading-snug rounded-lg bg-amber-500/10 border border-amber-400/40 text-amber-200 px-2.5 py-2">{t('menu.exportBlockWarn')}</p>

              {/* Section 1b: TIA Portal — format chooser (Ladder / SCL / STL) */}
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-1.5 px-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-400 shrink-0" />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300">
                    {t('menu.exportsSectionTia')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    hasVipAccess
                      ? setTiaChooserOpen(true)
                      : onOpenUpgrade(t('app.vipTiaReason'))
                  }
                  className="w-full min-h-[60px] px-3.5 py-3 rounded-lg bg-[#19212C] hover:bg-[#212B38] border border-teal-500/60 hover:border-teal-400/85 shadow-[0_0_16px_-4px_rgba(20,184,166,0.45)] text-start flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-md bg-teal-500/15 border border-teal-400/35 flex items-center justify-center shrink-0">
                      <FileCode2 className="w-4 h-4 text-teal-400 shrink-0" />
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span className="text-xs font-bold text-white">
                          {t('menu.exportTiaChooseTitle')}
                        </span>
                        <span dir="ltr" className="px-1.5 py-0.5 rounded bg-teal-500/15 border border-teal-400/35 text-[10px] font-mono font-bold text-teal-300 leading-none shrink-0">
                          .xml / .scl / .awl
                        </span>
                      </div>
                      <div className="text-[11px] text-[#A7B0BC] leading-snug break-words">
                        {t('menu.exportTiaChooseDesc')}
                      </div>
                    </div>
                  </div>
                  {!hasVipAccess && <Lock className="w-4 h-4 text-teal-300/85 shrink-0" />}
                </button>
              </div>

              {tiaChooserOpen && (
                <div
                  className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/60 p-3"
                  onClick={() => setTiaChooserOpen(false)}
                >
                  <div
                    className="w-full max-w-md rounded-2xl bg-[#19212C] border border-teal-500/50 p-4 space-y-2.5 shadow-2xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="text-sm font-bold text-white">{t('menu.tiaChooserTitle')}</div>
                    <div className="text-[11px] text-[#A7B0BC]">{t('menu.tiaChooserSubtitle')}</div>
                    <div className="text-[11px] leading-snug rounded-lg bg-amber-500/10 border border-amber-400/40 text-amber-200 px-2.5 py-2">{t('menu.exportBlockWarn')}</div>
                    {(
                      [
                        { kind: 'lad' as const, badge: '.xml', title: t('menu.exportTiaLadTitle'), desc: t('menu.exportTiaLadDesc') },
                        { kind: 'scl' as const, badge: '.scl', title: t('menu.exportTiaSclTitle'), desc: t('menu.exportTiaSclDesc') },
                        { kind: 'stl' as const, badge: '.awl', title: t('menu.exportTiaTitle'), desc: t('menu.exportTiaDesc') },
                      ]
                    ).map((opt) => (
                      <button
                        key={opt.kind}
                        type="button"
                        onClick={() => {
                          setTiaChooserOpen(false);
                          onExportTIA(opt.kind);
                        }}
                        className="w-full min-h-[56px] px-3.5 py-3 rounded-lg bg-[#131922] hover:bg-[#212B38] border border-teal-500/50 hover:border-teal-400/85 text-start cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white">{opt.title}</span>
                          <span dir="ltr" className="px-1.5 py-0.5 rounded bg-teal-500/15 border border-teal-400/35 text-[10px] font-mono font-bold text-teal-300 leading-none">
                            {opt.badge}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#A7B0BC] leading-snug mt-0.5">{opt.desc}</div>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setTiaChooserOpen(false)}
                      className="w-full min-h-[44px] rounded-lg bg-[#212B38] hover:bg-[#2B3644] text-xs font-bold text-white cursor-pointer transition-colors"
                    >
                      {t('menu.tiaChooserCancel')}
                    </button>
                  </div>
                </div>
              )}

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
                    className="w-full min-h-[56px] px-3.5 py-2.5 rounded-lg bg-[#19212C] hover:bg-[#202934] border border-amber-500/55 hover:border-amber-400/85 shadow-[0_0_14px_-4px_rgba(245,158,11,0.38)] text-start flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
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
                        <div className="text-[11px] text-[#A7B0BC] truncate">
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
                    className="w-full min-h-[56px] px-3.5 py-2.5 rounded-lg bg-[#19212C] hover:bg-[#202934] border border-amber-500/55 hover:border-amber-400/85 shadow-[0_0_14px_-4px_rgba(245,158,11,0.38)] text-start flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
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
                        <div className="text-[11px] text-[#A7B0BC] truncate">
                          {t('menu.importJsonDesc')}
                        </div>
                      </div>
                    </div>
                    {!hasVipAccess && <Lock className="w-4 h-4 text-amber-300/85 shrink-0" />}
                  </button>
                </div>
              </div>

              {/* Section 2b: Ready-made training sample (all 74 pieces) — Emerald accent */}
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-1.5 px-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    {t('menu.exportsSectionSample')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDownloadSample74()}
                  className="w-full min-h-[60px] px-3.5 py-3 rounded-lg bg-[#19212C] hover:bg-[#212B38] border border-emerald-500/60 hover:border-emerald-400/85 shadow-[0_0_16px_-4px_rgba(16,185,129,0.45)] text-start flex items-center justify-between gap-2.5 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-md bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
                      <Download className="w-4 h-4 text-emerald-400 shrink-0" />
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span className="text-xs font-bold text-white">
                          {t('menu.exportSample74Title')}
                        </span>
                        <span
                          dir="ltr"
                          className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-mono font-bold text-emerald-300 leading-none shrink-0"
                        >
                          .json
                        </span>
                      </div>
                      <div className="text-[11px] text-[#A7B0BC] leading-snug break-words">
                        {t('menu.exportSample74Desc')}
                      </div>
                    </div>
                  </div>
                  {!hasVipAccess && <Lock className="w-4 h-4 text-emerald-300/85 shrink-0" />}
                </button>
                {sampleDownloadError && (
                  <p className="text-xs text-[#E8EAED] bg-[#1E2733] border border-[#3D4C5E] rounded-lg px-2.5 py-1.5 font-medium">
                    {sampleDownloadError}
                  </p>
                )}
              </div>

              {/* Section 3: Documents, Image & STL — Neutral styling */}
              <div className="space-y-1.5 pt-2.5 border-t border-[#2B3644]/80 min-w-0">
                <div className="flex items-center gap-1.5 px-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#A7B0BC]">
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
                    className="w-full min-h-[52px] px-3.5 py-2.5 rounded-lg bg-[#1E2733] hover:bg-[#2B3644] border border-[#2B3644] text-start flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-[#E8EAED] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">{t('menu.exportPdfTitle')}</div>
                        <div className="text-[11px] text-[#A7B0BC] truncate">
                          {t('menu.exportPdfDesc')}
                        </div>
                      </div>
                    </div>
                    {!hasVipAccess && <Lock className="w-4 h-4 text-[#A7B0BC] shrink-0" />}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      hasVipAccess
                        ? onExportPNG()
                        : onOpenUpgrade(t('app.vipPngReason'))
                    }
                    className="w-full min-h-[52px] px-3.5 py-2.5 rounded-lg bg-[#1E2733] hover:bg-[#2B3644] border border-[#2B3644] text-start flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ImageIcon className="w-4 h-4 text-[#E8EAED] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">{t('menu.exportPngTitle')}</div>
                        <div className="text-[11px] text-[#A7B0BC] truncate">
                          {t('menu.exportPngDesc')}
                        </div>
                      </div>
                    </div>
                    {!hasVipAccess && <Lock className="w-4 h-4 text-[#A7B0BC] shrink-0" />}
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
                    className="w-full min-h-[52px] px-3.5 py-2.5 rounded-lg bg-[#1E2733] hover:bg-[#2B3644] border border-[#2B3644] text-start flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Code2 className="w-4 h-4 text-[#E8EAED] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">{t('menu.viewStlTitle')}</div>
                        <div className="text-[11px] text-[#A7B0BC] truncate">
                          {t('menu.viewStlDesc')}
                        </div>
                      </div>
                    </div>
                    {!hasVipAccess && <Lock className="w-4 h-4 text-[#A7B0BC] shrink-0" />}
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
                  <p className="text-[11px] text-[#A7B0BC]">
                    {t('menu.simSubtitle')}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#1E2733] border border-[#2B3644] text-[10px] font-mono font-bold text-[#E8EAED] shrink-0 flex items-center gap-1">
                  {!hasVipAccess && <Lock className="w-3 h-3" />}
                  <span>{hasVipAccess ? t('menu.vipShort') : t('menu.lockedBadge')}</span>
                </span>
              </div>

              {/* Step-by-step scan + Speed control */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-[#1E2733] border border-[#2B3644] p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{t('menu.stepScanTitle')}</span>
                    <span className="font-mono text-[11px] text-[#A7B0BC] tabular-nums">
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
                    className="w-full min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-white border border-[#3D4C5E] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {hasVipAccess ? (
                      <StepForward className="w-4 h-4 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 shrink-0 text-[#A7B0BC]" />
                    )}
                    <span>{t('menu.stepScanBtn')}</span>
                  </button>
                </div>

                <div className="rounded-lg bg-[#1E2733] border border-[#2B3644] p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{t('menu.simSpeedTitle')}</span>
                    <span dir="ltr" className="font-mono text-[11px] text-[#A7B0BC] tabular-nums">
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
                              : 'bg-[#131922] hover:bg-[#2B3644] text-[#E8EAED] border-[#2B3644]'
                          }`}
                        >
                          {!hasVipAccess && <Lock className="w-3 h-3 text-[#A7B0BC]" />}
                          <span>{speed}x</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* I/O History Log */}
              <div className="rounded-lg bg-[#1E2733] border border-[#2B3644] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    {!hasVipAccess && <Lock className="w-3.5 h-3.5 text-[#A7B0BC]" />}
                    <span>{t('menu.ioHistoryTitle', { count: ioHistory.length })}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      hasVipAccess
                        ? onClearIoHistory()
                        : onOpenUpgrade(t('app.vipHistoryReason'))
                    }
                    className="min-h-[34px] px-2.5 rounded-md bg-[#2B3644] hover:bg-[#364455] border border-[#3D4C5E] text-[11px] font-semibold text-[#E8EAED] flex items-center gap-1 cursor-pointer"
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
                    className="w-full min-h-[56px] px-3 py-2.5 rounded-lg bg-[#131922] hover:bg-[#2B3644]/60 border border-[#2B3644] text-xs text-[#A7B0BC] text-start flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span>
                      {t('menu.ioHistoryLocked')}
                    </span>
                    <Lock className="w-4 h-4 text-[#E8EAED] shrink-0" />
                  </button>
                ) : ioHistory.length === 0 ? (
                  <div className="rounded-lg bg-[#131922] border border-[#2B3644] px-3 py-2.5 text-[11px] text-[#A7B0BC]">
                    {t('menu.ioHistoryEmpty')}
                  </div>
                ) : (
                  <div dir="ltr" className="max-h-40 overflow-y-auto tia-scroll space-y-1">
                    {ioHistory.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-md bg-[#131922] border border-[#2B3644] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[#A7B0BC] shrink-0 tabular-nums">
                            {entry.timeLabel}
                          </span>
                          <span className="font-bold text-white shrink-0">
                            {entry.address}
                          </span>
                          {entry.symbol && (
                            <span className="text-[#A7B0BC] truncate">
                              ({entry.symbol})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] uppercase text-[#A7B0BC]">
                            {entry.source === 'step' ? t('app.sourceStep') : t('app.sourceRun')}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              entry.nextValue
                                ? 'bg-[#22C55E] text-white'
                                : 'bg-[#2B3644] text-[#E8EAED]'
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
                  className="min-h-[40px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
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
                  className="w-full rounded-lg bg-[#131922] hover:bg-[#1E2733] border border-[#2B3644] p-4 text-start flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#A7B0BC]" />
                      <span>{t('menu.stlLockedTitle')}</span>
                    </div>
                    <p className="text-[11px] text-[#A7B0BC]">
                      {t('menu.stlLockedDesc')}
                    </p>
                  </div>
                  <span className="px-3 py-1.5 rounded-lg bg-[#2B3644] border border-[#3D4C5E] text-xs font-semibold text-white shrink-0">
                    {t('menu.upgradeBtn')}
                  </span>
                </button>
              ) : (
                <pre
                  dir="ltr"
                  className="w-full p-3 rounded-lg bg-[#131922] border border-[#2B3644] font-mono text-xs leading-relaxed text-[#E8EAED] text-left overflow-x-auto tia-scroll"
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
                              ? 'text-[#A7B0BC] italic'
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
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#1E2733] border border-[#2B3644] p-2.5">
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
                        ? 'bg-[#2B3644] border-[#E8EAED] text-white'
                        : 'bg-[#2B3644] border-[#3D4C5E] text-[#E8EAED]'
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
                        ? 'bg-[#2B3644] border-[#E8EAED] text-white'
                        : 'bg-[#2B3644] border-[#3D4C5E] text-[#A7B0BC]'
                    }`}
                  >
                    {t('menu.warnCount', { count: validationSummary.totalWarnings })}
                  </span>
                  {validationSummary.totalInfos > 0 && (
                    <span className="px-2 py-0.5 rounded border bg-[#2B3644] border-[#3D4C5E] text-[#E8EAED]">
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
                      className={`rounded-lg border p-2.5 space-y-2 bg-[#1E2733] transition-colors ${
                        isFocusedNet
                          ? errCount > 0
                            ? 'border-[#EF4444]/80'
                            : warnCount > 0
                              ? 'border-amber-400/80'
                              : 'border-[#E8EAED]/60'
                          : errCount > 0
                            ? 'border-[#E8EAED]/60'
                            : warnCount > 0
                              ? 'border-[#4A5A6D]'
                              : 'border-[#2B3644]'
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
                          <span className="px-2 py-0.5 rounded bg-[#2B3644] border border-[#3D4C5E] text-[11px] font-mono font-semibold text-[#E8EAED] flex items-center gap-1 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{t('menu.validLad')}</span>
                          </span>
                        ) : (
                          <span dir="ltr" className="px-2 py-0.5 rounded bg-[#2B3644] border border-[#3D4C5E] text-[10px] font-mono font-bold text-[#E8EAED] shrink-0 tabular-nums">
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
                                className={`rounded-md border bg-[#131922] p-2 text-xs text-[#E8EAED] space-y-0.5 transition-all ${
                                  isFocusedRule
                                    ? isErr
                                      ? 'border-[#EF4444] ring-1 ring-[#EF4444]/65'
                                      : isWarn
                                        ? 'border-amber-400 ring-1 ring-amber-400/65'
                                        : 'border-[#E8EAED]'
                                    : 'border-[#3D4C5E]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 font-semibold text-white min-w-0">
                                    {isErr ? (
                                      <AlertCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                                    ) : isWarn ? (
                                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    ) : (
                                      <Info className="w-3.5 h-3.5 text-[#A7B0BC] shrink-0" />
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
                                          : 'bg-[#2B3644] border-[#3D4C5E] text-white'
                                    }`}
                                  >
                                    {v.ruleCode} · {v.severity}
                                  </span>
                                </div>
                                <p className="text-[11px] leading-snug text-[#E8EAED]">
                                  {tv.message}
                                </p>
                                <p className="text-[10px] font-mono text-[#A7B0BC]">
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
              <div className="rounded-lg bg-[#1E2733] border border-[#2B3644] p-2.5 text-[10.5px] text-[#A7B0BC] space-y-1">
                <div className="font-semibold text-white">{t('menu.docsTitle')}</div>
                <div>{t('menu.docsLine1')}</div>
                <div>{t('menu.docsLine2')}</div>
                <div>{t('menu.docsLine3')}</div>
              </div>
            </div>
          )}

          {section === 'presets' && (
            <div className="space-y-2">
              <p className="text-xs text-[#A7B0BC]">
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
                      className="min-h-[60px] p-3 rounded-lg bg-[#1E2733] hover:bg-[#2B3644] border border-[#2B3644] text-start transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-bold text-white">{copy.name}</div>
                      <div className="text-[11px] text-[#A7B0BC] mt-0.5 leading-snug">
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
              <p className="text-xs text-[#A7B0BC]">
                {t('menu.symbolsIntro')}
              </p>
              <div dir="ltr" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {COMMON_SYMBOL_ADDRS.map((addr) => (
                  <div
                    key={addr}
                    className="flex items-center gap-1.5 bg-[#1E2733] border border-[#2B3644] rounded-lg px-2 py-1"
                  >
                    <span className="font-mono text-xs font-bold text-white w-10 shrink-0 tabular-nums">
                      {addr}
                    </span>
                    <input
                      type="text"
                      value={symbols[addr] || ''}
                      onChange={(e) => onUpdateSymbol(addr, e.target.value.toUpperCase())}
                      placeholder={t('menu.tagPlaceholder')}
                      className="w-full min-h-[36px] bg-transparent text-xs font-mono text-[#E8EAED] placeholder:text-[#A7B0BC] focus:outline-none"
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
                <span className="text-xs font-medium text-[#A7B0BC]">{t('menu.scanCycleLabel')}</span>
                <div dir="ltr" className="grid grid-cols-3 gap-1.5">
                  {[50, 100, 250].map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => onChangeScanInterval(ms)}
                      className={`min-h-[44px] rounded-lg font-mono text-xs font-semibold border cursor-pointer ${
                        scanIntervalMs === ms
                          ? 'bg-[#2B3644] text-white border-[#E8EAED]'
                          : 'bg-[#1E2733] hover:bg-[#2B3644] text-[#A7B0BC] border-[#2B3644]'
                      }`}
                    >
                      {t('menu.msUnit', { ms })}
                    </button>
                  ))}
                </div>
              </div>

              {/* Schematic Theme */}
              <div className="space-y-1">
                <span className="text-xs font-medium text-[#A7B0BC]">{t('menu.canvasThemeLabel')}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeTheme('dark')}
                    className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
                      theme === 'dark'
                        ? 'bg-[#2B3644] text-white border-[#E8EAED]'
                        : 'bg-[#1E2733] hover:bg-[#2B3644] text-[#A7B0BC] border-[#2B3644]'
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
                        ? 'bg-[#2B3644] text-white border-[#E8EAED]'
                        : 'bg-[#1E2733] hover:bg-[#2B3644] text-[#A7B0BC] border-[#2B3644]'
                    }`}
                  >
                    <Sun className="w-4 h-4" />
                    <span>{t('menu.themeLight')}</span>
                  </button>
                </div>
              </div>

              {/* Reset I/O (JSON import/export lives in Exports only) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onResetIO}
                  className="min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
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
                  className="min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {!hasVipAccess && <Lock className="w-3.5 h-3.5 text-[#A7B0BC]" />}
                  <Download className="w-4 h-4" />
                  <span>{t('menu.exportJsonTitle')}</span>
                </button>
              </div>

            </div>
          )}

          {/* Hidden JSON file input (Exports tab) */}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
          />

        </div>
      </div>
      )}
      </div>
    </div>
  );
};
