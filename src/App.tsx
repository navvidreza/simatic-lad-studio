import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BottomTab,
  BoxPinKey,
  ElementNode,
  ElementType,
  EvaluationResult,
  InputSwitchMode,
  IoHistoryEntry,
  Network,
  PlcMemory,
  PresetProgram,
  ProjectSnapshot,
  RuleViolation,
  SavedProjectRecord,
  SchematicTheme,
  SelectionTarget,
  ServerEntitlement,
  SimSpeed,
  VipAccessStatus,
} from './types/plc';
import {
  EmptyBranchTarget,
  addParallelLegToBranch,
  clearBoxPinRow,
  cloneMemory,
  createDefaultElement,
  createInitialMemory,
  deleteBranchById,
  deleteBranchLeg,
  deleteNetworkById,
  deleteNodeById,
  evaluateProgram,
  canExtendBranchF9,
  extendBranchF9,
  extractProgramBitAddresses,
  findElementById,
  findParentBranchId,
  findPinContext,
  genId,
  getBoxPinLabel,
  getBranchClosingOptions,
  insertNodeAtSelection,
  isMultiPinBoxType,
  migrateNetworks,
  moveNodeInSeries,
  normalizeImportedProject,
  openBranchF8,
  setAnalogInput,
  setBranchCloseTarget,
  uncloseBranch,
  updateElementById,
} from './engine/plcEngine';
import {
  checkElementInsertAllowed,
  checkElementUpdateAllowed,
  checkF8BranchAllowed,
  validateProgramRules,
} from './engine/siemensRules';
import { evaluateRunGate, formatBlockingIssue } from './engine/runGate';
import { AlertCircle, AlertTriangle, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { LadderView, SelectOpenPanel } from './components/LadderView';
import { InstructionToolbar, ToolbarAction } from './components/InstructionToolbar';
import { BranchClosePicker } from './components/BranchClosePicker';
import { IORack } from './components/IORack';
import type { MenuSection } from './components/MenuDrawer';
import { BottomNav } from './components/BottomNav';
import { AuthSession, LoginScreen } from './components/LoginScreen';
import { SplashScreen } from './components/SplashScreen';
import { AndroidUpdateBanner } from './components/AndroidUpdateBanner';
import { PermissionsGate, permissionsAccepted } from './components/PermissionsGate';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import {
  BACK_PRIORITY,
  handleBackPress,
  setBackFallback,
  useBackLayer,
} from './utils/backStack';
import { canOpenTab, canUseVaraAi } from './engine/vipGate';
import { LanguageSelectScreen } from './components/LanguageSelectScreen';
import { useI18n } from './i18n/LanguageContext';
import {
  Language,
  TranslationKey,
  getPresetCopy,
  getTemplateCopy,
  localizeNetworkTitle,
  translateBranchShortLabel,
  translatePlacementGuardReason,
  translateRuleViolation,
} from './i18n/translations';
import {
  NativeSaveDirectory,
  isolateLtr,
  saveTextFile,
} from './utils/saveExportFile';
import { apiUrl } from './config';
import {
  FREE_PROJECT_LIMIT,
  clearAuthSession,
  createNewProjectFromSnapshot,
  createNewSavedProject,
  deleteSavedProject,
  getVipAccessStatus,
  loadAuthSession,
  loadSavedProjects,
  migrateAccountStorageKey,
  cacheServerTrial,
  saveAuthSession,
  updateSavedProjectSnapshot,
} from './engine/projectStorage';
import { recordTombstone, syncProjects } from './engine/projectSync';

const MAX_HISTORY = 50;

// Heavy non-initial screens/panels are code-split so app opening (splash ->
// language -> login/projects) does not parse them up front. Each chunk is a
// local asset, so first open on device is a fast local load; afterwards the
// module stays cached for the session. Behaviour is unchanged.
const EditDrawer = lazy(() =>
  import('./components/EditDrawer').then((m) => ({ default: m.EditDrawer }))
);
const MenuDrawer = lazy(() =>
  import('./components/MenuDrawer').then((m) => ({ default: m.MenuDrawer }))
);
const HardwareScreen = lazy(() =>
  import('./components/HardwareScreen').then((m) => ({ default: m.HardwareScreen }))
);
const ProjectsScreen = lazy(() =>
  import('./components/ProjectsScreen').then((m) => ({ default: m.ProjectsScreen }))
);
const ProfileScreen = lazy(() =>
  import('./components/ProfileScreen').then((m) => ({ default: m.ProfileScreen }))
);
const UpgradeModal = lazy(() =>
  import('./components/UpgradeScreen').then((m) => ({ default: m.UpgradeModal }))
);

// Minimal themed placeholders shown only while a local chunk loads.
const PanelFallback = () => (
  <div
    aria-hidden="true"
    className="w-full shrink-0 bg-[#19212C] border-t border-[#2B3644] px-3 py-4"
  >
    <div className="h-3 w-28 rounded bg-[#2B3644] animate-pulse" />
  </div>
);
// Warm the next likely chunks during idle time (e.g. while the splash or
// editor is on screen) so first navigation does not wait on chunk parsing.
// Local assets only; failures are ignored and Suspense still covers the load.
const preloadOnIdle = (loaders: Array<() => Promise<unknown>>) => {
  const run = () => loaders.forEach((load) => void load().catch(() => undefined));
  const ric = (
    window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    }
  ).requestIdleCallback;
  if (ric) ric(run, { timeout: 2000 });
  else window.setTimeout(run, 600);
};

const ScreenFallback = () => (
  <div aria-hidden="true" className="flex-1 min-h-0 w-full bg-[#131922] p-4">
    <div className="h-4 w-36 rounded bg-[#2B3644] animate-pulse" />
    <div className="mt-4 h-24 rounded-xl bg-[#19212C] border border-[#2B3644] animate-pulse" />
  </div>
);

interface HistoryState {
  past: ProjectSnapshot[];
  present: ProjectSnapshot;
  future: ProjectSnapshot[];
}

interface SimaticWorkspaceProps {
  project: SavedProjectRecord;
  onSaveProject: (projectId: string, snapshot: ProjectSnapshot) => void;
  onBackToProjects: () => void;
  username: string;
  isBuiltinAdmin?: boolean;
  isVip: boolean;
  /** Permanent VIP/admin only; free + 1-day trial cannot use Vara AI. */
  canUseAi: boolean;
  vipStatus: VipAccessStatus;
  onOpenUpgrade: (reason?: string) => void;
  onStartTrial: () => void;
  /** Server check (GET /api/entitlement) run before every VIP export. */
  onVerifyVipExport: () => Promise<'ok' | 'denied' | 'offline'>;
  onAiCircuitRequest: (prompt: string, constraints?: any, context?: any, requestId?: string) => Promise<{ ok: boolean; error?: string; circuit?: any; ir?: any; explanation?: string; scenario?: string; suggestions?: string[]; warnings?: string[]; ledgerUpdates?: Array<{ id: string; status: string }>; escalated?: boolean; answer?: string; brief?: string; ready?: boolean; kind?: string; provider?: string; requestHash?: string; remaining?: number | null; limit?: number | null; unlimited?: boolean }>;
  onAiFeedbackRequest?: (payload: any) => Promise<{ ok: boolean; verified?: boolean }>;
  onCreateProjectFromTemplate: (template: PresetProgram) => void;
  onOpenProfile: () => void;
  appTheme: SchematicTheme;
  onChangeAppTheme: (theme: SchematicTheme) => void;
}

function SimaticWorkspace({
  project,
  onSaveProject,
  onBackToProjects,
  username,
  isBuiltinAdmin,
  isVip,
  canUseAi,
  vipStatus,
  onOpenUpgrade,
  onStartTrial,
  onVerifyVipExport,
  onAiCircuitRequest,
  onAiFeedbackRequest,
  onCreateProjectFromTemplate,
  onOpenProfile,
  appTheme,
  onChangeAppTheme,
}: SimaticWorkspaceProps) {
  const { t, lang } = useI18n();
  const [history, setHistory] = useState<HistoryState>(() => ({
    past: [],
    present: {
      networks: migrateNetworks(structuredClone(project.snapshot.networks)),
      symbols: { ...(project.snapshot.symbols || {}) },
      words: project.snapshot.words ? { ...project.snapshot.words } : undefined,
      customIO: project.snapshot.customIO ? [...project.snapshot.customIO] : undefined,
    },
    future: [],
  }));

  const { networks, symbols } = history.present;
  const hasVipAccess = vipStatus.effectiveVip || isVip;

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isStepActive, setIsStepActive] = useState<boolean>(false);
  const [simSpeed, setSimSpeed] = useState<SimSpeed>(1);
  const effectiveSimSpeed: SimSpeed = hasVipAccess ? simSpeed : 1;
  const [scanCount, setScanCount] = useState<number>(0);
  const [ioHistory, setIoHistory] = useState<IoHistoryEntry[]>([]);
  const [scanIntervalMs, setScanIntervalMs] = useState<number>(50);
  const [activeTab, setActiveTab] = useState<BottomTab>('io');
  const [toast, setToast] = useState<{ msg: string; durationMs: number; seq: number } | null>(null);
  const toastSeqRef = useRef<number>(0);
  const showToast = useCallback((msg: string, durationMs = 2600) => {
    toastSeqRef.current += 1;
    setToast({ msg, durationMs, seq: toastSeqRef.current });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.durationMs);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const onStorageError = () =>
      showToast('ذخیره پروژه‌ها روی دستگاه انجام نشد؛ فضای ذخیره‌سازی پر است یا داده خراب شده است.', 6000);
    window.addEventListener('simatic-storage-error', onStorageError);
    return () => window.removeEventListener('simatic-storage-error', onStorageError);
  }, [showToast]);
  // ESP32 is VIP-only (upgrade prompt); other tabs are open.
  const handleSelectTab = useCallback(
    (tab: BottomTab) => {
      if (!canOpenTab(tab, hasVipAccess, isBuiltinAdmin, username)) {
        onOpenUpgrade(t('vip.esp32LockReason'));
        return;
      }
      setActiveTab(tab);
    },
    [hasVipAccess, isBuiltinAdmin, username, onOpenUpgrade, t]
  );
  // If access is lost while a gated section is open (VIP/trial expiry, role change), leave it.
  useEffect(() => {
    if (!canOpenTab(activeTab, hasVipAccess, isBuiltinAdmin, username)) setActiveTab('io');
  }, [activeTab, hasVipAccess, isBuiltinAdmin, username]);
  const [menuSection, setMenuSection] = useState<MenuSection>(() => { if (!canUseAi) return 'rules'; try { const pp = JSON.parse(window.localStorage.getItem('vara-ai-pending-v1:' + username) || 'null'); return pp?.projectId === project.id ? 'ai' : 'rules'; } catch { return 'rules'; } });
  const [switchMode, setSwitchMode] = useState<InputSwitchMode>('latch');
  const [isIOMinimized, setIsIOMinimized] = useState<boolean>(false);
  const [isInstructionsMinimized, setIsInstructionsMinimized] = useState<boolean>(false);
  const [isEditMinimized, setIsEditMinimized] = useState<boolean>(false);
  const [menuView, setMenuView] = useState<'closed' | 'drawer' | 'sheet'>(() => { if (!canUseAi) return 'closed'; try { const pp = JSON.parse(window.localStorage.getItem('vara-ai-pending-v1:' + username) || 'null'); return pp?.projectId === project.id ? 'sheet' : 'closed'; } catch { return 'closed'; } });
  // If permanent VIP/admin access is lost (or was trial/free), leave Vara AI.
  useEffect(() => {
    if (!canUseAi && menuSection === 'ai') {
      setMenuSection('rules');
      setMenuView((v) => (v === 'sheet' ? 'closed' : v));
    }
  }, [canUseAi, menuSection]);
  const theme = appTheme;
  const setTheme = onChangeAppTheme;
  const [runBlockedBannerVisible, setRunBlockedBannerVisible] = useState<boolean>(false);
  const [runBlockedReason, setRunBlockedReason] = useState<'tap' | 'auto_stop'>('tap');
  const [highlightedNetworkId, setHighlightedNetworkId] = useState<string | null>(null);
  const [scrollTarget, setScrollTarget] = useState<{ networkId: string; seq: number } | null>(null);
  const [focusRuleTarget, setFocusRuleTarget] = useState<{
    networkId: string;
    ruleId?: string;
    seq: number;
  } | null>(null);
  const [pendingDeleteNetworkId, setPendingDeleteNetworkId] = useState<string | null>(null);
  const [hardwareConnected, setHardwareConnected] = useState<boolean>(false);
  // Mount the ESP32 screen lazily on first visit (it is heavy and most
  // sessions never open it); once mounted it stays mounted so the board
  // connection survives tab switches, as before.
  const [hardwareMounted, setHardwareMounted] = useState<boolean>(false);
  useEffect(() => {
    if (activeTab === 'hardware') setHardwareMounted(true);
  }, [activeTab]);
  useEffect(() => {
    preloadOnIdle([
      () => import('./components/EditDrawer'),
      () => import('./components/MenuDrawer'),
    ]);
  }, []);

  const highlightTimerRef = useRef<number | null>(null);
  const navSeqRef = useRef<number>(0);

  const customIO = history.present.customIO ?? [];
  const programBitAddresses = useMemo(
    () => extractProgramBitAddresses(networks),
    [networks]
  );
  const validationSummary = useMemo(
    () => validateProgramRules(networks),
    [networks]
  );
  const runGate = useMemo(
    () => evaluateRunGate(validationSummary),
    [validationSummary]
  );
  const blockingIssues = runGate.issues;
  const formattedBlockingIssues = useMemo(
    () => blockingIssues.map((v) => formatBlockingIssue(v, lang)),
    [blockingIssues, lang]
  );

  const [selection, setSelection] = useState<SelectionTarget>(() => ({
    networkId: history.present.networks[0]?.id ?? '',
    nodeId: null,
  }));

  const memoryRef = useRef<PlcMemory>(createInitialMemory(history.present.words));
  const networksRef = useRef<Network[]>(networks);
  const symbolsRef = useRef<Record<string, string>>(symbols);
  const isRunningRef = useRef<boolean>(isRunning);
  const isStepActiveRef = useRef<boolean>(isStepActive);
  const hasVipRef = useRef<boolean>(hasVipAccess);

  networksRef.current = networks;
  symbolsRef.current = symbols;
  isRunningRef.current = isRunning;
  isStepActiveRef.current = isStepActive;
  hasVipRef.current = hasVipAccess;

  const [evaluation, setEvaluation] = useState<EvaluationResult>(() =>
    evaluateProgram(networks, memoryRef.current, 0, false)
  );

  const hardwareQOutputs = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) =>
        Boolean(evaluation.memory.outputs[`Q0.${i}`])
      ),
    [evaluation.memory.outputs]
  );

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const focusProblemNetwork = useCallback((networkId: string, nodeId?: string | null) => {
    setSelection({ networkId, nodeId: nodeId ?? null });
    navSeqRef.current += 1;
    setScrollTarget({ networkId, seq: navSeqRef.current });
    setHighlightedNetworkId(networkId);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedNetworkId(null);
      highlightTimerRef.current = null;
    }, 2600);
  }, []);

  // Persist active project snapshot to saved projects in localStorage on edits
  const didMountProjectRef = useRef(false);
  useEffect(() => {
    if (!didMountProjectRef.current) {
      didMountProjectRef.current = true;
      return;
    }
    onSaveProject(project.id, history.present);
  }, [project.id, history.present, onSaveProject]);

  const appendIoTransitions = useCallback(
    (
      prevMem: PlcMemory,
      nextMem: PlcMemory,
      source: 'run' | 'step',
      activeSymbols: Record<string, string>
    ) => {
      const changes: IoHistoryEntry[] = [];
      const now = new Date();
      const timeLabel = now.toLocaleTimeString(undefined, {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const timestamp = now.getTime();

      const inputKeys = new Set([
        ...Object.keys(prevMem.inputs),
        ...Object.keys(nextMem.inputs),
      ]);
      for (const addr of Array.from(inputKeys).sort()) {
        const pv = Boolean(prevMem.inputs[addr]);
        const nv = Boolean(nextMem.inputs[addr]);
        if (pv !== nv) {
          changes.push({
            id: genId('io'),
            timestamp,
            timeLabel,
            address: addr,
            symbol: activeSymbols[addr] || undefined,
            kind: 'I',
            prevValue: pv,
            nextValue: nv,
            source,
          });
        }
      }

      const outputKeys = new Set([
        ...Object.keys(prevMem.outputs),
        ...Object.keys(nextMem.outputs),
      ]);
      for (const addr of Array.from(outputKeys).sort()) {
        const pv = Boolean(prevMem.outputs[addr]);
        const nv = Boolean(nextMem.outputs[addr]);
        if (pv !== nv) {
          changes.push({
            id: genId('io'),
            timestamp,
            timeLabel,
            address: addr,
            symbol: activeSymbols[addr] || undefined,
            kind: 'Q',
            prevValue: pv,
            nextValue: nv,
            source,
          });
        }
      }

      if (changes.length > 0) {
        setIoHistory((prev) => [...changes.reverse(), ...prev].slice(0, 120));
      }
    },
    []
  );

  // Run an immediate single PLC scan step
  const runScanStep = useCallback(
    (dtMs: number, forceStepRun = false) => {
      const prevMem = memoryRef.current;
      const runFlag = forceStepRun || isRunningRef.current;
      const res = evaluateProgram(networksRef.current, prevMem, dtMs, runFlag);
      memoryRef.current = res.memory;
      setEvaluation(res);
      if (runFlag && hasVipRef.current) {
        appendIoTransitions(
          prevMem,
          res.memory,
          forceStepRun ? 'step' : 'run',
          symbolsRef.current
        );
      }
    },
    [appendIoTransitions]
  );

  // Periodic OB1 scan cycle loop (respects VIP simulation speed multiplier)
  useEffect(() => {
    let lastTs = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(500, Math.max(10, (now - lastTs) * effectiveSimSpeed));
      lastTs = now;
      if (isRunningRef.current) {
        runScanStep(dt);
      }
    }, scanIntervalMs);
    return () => window.clearInterval(timer);
  }, [scanIntervalMs, effectiveSimSpeed, runScanStep]);

  // Re-evaluate immediately when RUN/STOP or networks change
  useEffect(() => {
    runScanStep(0);
  }, [isRunning, networks, runScanStep]);

  // If ANY Siemens-rule issue (error OR warning, including W_TC_Q) is introduced while running,
  // auto-stop immediately, de-energise outputs, show the issue banner, and highlight the first problem network.
  // When all blocking issues are fixed, auto-clear the banner.
  useEffect(() => {
    if (runGate.canRun) {
      setRunBlockedBannerVisible(false);
      return;
    }
    if (isRunning || isStepActive) {
      isRunningRef.current = false;
      isStepActiveRef.current = false;
      setIsRunning(false);
      setIsStepActive(false);
      runScanStep(0);
      setRunBlockedReason('auto_stop');
      setRunBlockedBannerVisible(true);
      if (runGate.firstProblemNetworkId) {
        focusProblemNetwork(runGate.firstProblemNetworkId, runGate.firstProblemNodeId);
      }
    }
  }, [runGate, isRunning, isStepActive, runScanStep, focusProblemNetwork]);

  // Commit a new snapshot into Undo/Redo history
  const commitProject = useCallback(
    (updater: (prev: ProjectSnapshot) => ProjectSnapshot) => {
      setHistory((prev) => {
        const nextPresent = updater(prev.present);
        const nextPast = [...prev.past, prev.present].slice(-MAX_HISTORY);
        return {
          past: nextPast,
          present: nextPresent,
          future: [],
        };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      const nextPast = prev.past.slice(0, -1);
      return {
        past: nextPast,
        present: previous,
        future: [prev.present, ...prev.future].slice(0, MAX_HISTORY),
      };
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      const nextFuture = prev.future.slice(1);
      return {
        past: [...prev.past, prev.present].slice(-MAX_HISTORY),
        present: next,
        future: nextFuture,
      };
    });
  }, []);

  // Ensure selection always points to an existing network
  const activeSelection = useMemo<SelectionTarget>(() => {
    if (networks.some((n) => n.id === selection.networkId)) {
      return selection;
    }
    return { networkId: networks[0]?.id ?? '', nodeId: null };
  }, [networks, selection]);

  const selectedNetworkIndex = useMemo(
    () => networks.findIndex((n) => n.id === activeSelection.networkId),
    [networks, activeSelection.networkId]
  );

  const selectedNetwork =
    selectedNetworkIndex >= 0 ? networks[selectedNetworkIndex] : null;

  const selectedElement = useMemo(
    () =>
      findElementById(
        networks,
        activeSelection.networkId,
        activeSelection.nodeId
      ),
    [networks, activeSelection.networkId, activeSelection.nodeId]
  );

  const parentBranchId = useMemo(
    () =>
      findParentBranchId(
        networks,
        activeSelection.networkId,
        activeSelection.nodeId
      ),
    [networks, activeSelection.networkId, activeSelection.nodeId]
  );

  const pinParentContext = useMemo(
    () =>
      findPinContext(
        networks,
        activeSelection.networkId,
        activeSelection.nodeId
      ),
    [networks, activeSelection.networkId, activeSelection.nodeId]
  );

  const activeBoxPin: BoxPinKey | undefined = useMemo(() => {
    if (
      selectedElement &&
      isMultiPinBoxType(selectedElement.type) &&
      activeSelection.pinOwnerId === selectedElement.id &&
      activeSelection.pinName
    ) {
      return activeSelection.pinName;
    }
    return undefined;
  }, [selectedElement, activeSelection.pinOwnerId, activeSelection.pinName]);

  const selectedEmptyBranch = useMemo(() => {
    if (
      !activeSelection.nodeId &&
      activeSelection.branchId !== undefined &&
      activeSelection.legIndex !== undefined
    ) {
      const pinOwner = activeSelection.pinOwnerId
        ? findElementById(networks, activeSelection.networkId, activeSelection.pinOwnerId) ?? undefined
        : undefined;
      return {
        branchId: activeSelection.branchId,
        legIndex: activeSelection.legIndex,
        pinOwner,
        pinName: activeSelection.pinName,
      };
    }
    return null;
  }, [activeSelection, networks]);

  const activeBranchId = activeSelection.branchId ?? parentBranchId ?? null;
  const activeBranchClosingInfo = useMemo(
    () =>
      activeBranchId
        ? getBranchClosingOptions(networks, activeSelection.networkId, activeBranchId)
        : null,
    [networks, activeSelection.networkId, activeBranchId]
  );
  const f9Applicable = useMemo(
    () => canExtendBranchF9(networks, activeSelection),
    [networks, activeSelection]
  );

  const handleToggleRun = useCallback(() => {
    if (isRunningRef.current) {
      isRunningRef.current = false;
      isStepActiveRef.current = false;
      setIsRunning(false);
      setIsStepActive(false);
      runScanStep(0);
      showToast(t('app.toastStop'));
      return;
    }

    if (!runGate.canRun) {
      isRunningRef.current = false;
      isStepActiveRef.current = false;
      setIsRunning(false);
      setIsStepActive(false);
      runScanStep(0);
      setRunBlockedReason('tap');
      setRunBlockedBannerVisible(true);
      if (runGate.firstProblemNetworkId) {
        focusProblemNetwork(runGate.firstProblemNetworkId, runGate.firstProblemNodeId);
      }
      return;
    }

    setRunBlockedBannerVisible(false);
    isStepActiveRef.current = false;
    setIsStepActive(false);
    isRunningRef.current = true;
    setIsRunning(true);
    showToast(t('app.toastRun'));
    // Pressing RUN from any section jumps straight to I/O so the virtual
    // pushbuttons/outputs are at hand (collaborator feature).
    setActiveTab('io');
    setIsIOMinimized(false);
  }, [runGate, runScanStep, focusProblemNetwork, showToast, t]);

  const handleStepScan = useCallback(() => {
    if (!hasVipAccess) {
      onOpenUpgrade(t('app.vipStepReason'));
      return;
    }
    if (!runGate.canRun) {
      isRunningRef.current = false;
      isStepActiveRef.current = false;
      setIsRunning(false);
      setIsStepActive(false);
      runScanStep(0);
      setRunBlockedReason('tap');
      setRunBlockedBannerVisible(true);
      if (runGate.firstProblemNetworkId) {
        focusProblemNetwork(runGate.firstProblemNetworkId, runGate.firstProblemNodeId);
      }
      return;
    }
    setRunBlockedBannerVisible(false);
    if (isRunningRef.current) {
      isRunningRef.current = false;
      setIsRunning(false);
    }
    isStepActiveRef.current = true;
    setIsStepActive(true);
    const stepDt = Math.max(10, Math.round(scanIntervalMs * effectiveSimSpeed));
    runScanStep(stepDt, true);
    setScanCount((c) => c + 1);
  }, [
    hasVipAccess,
    onOpenUpgrade,
    runGate,
    scanIntervalMs,
    effectiveSimSpeed,
    runScanStep,
    focusProblemNetwork,
    t,
  ]);

  const handleNewNetwork = useCallback(() => {
    const newNetId = genId('net');
    commitProject((prev) => ({
      ...prev,
      networks: [
        ...prev.networks,
        {
          id: newNetId,
          title: `Network ${prev.networks.length + 1}`,
          comment: '',
          nodes: [],
        },
      ],
    }));
    setSelection({ networkId: newNetId, nodeId: null });
    setActiveTab('instructions');
    setIsInstructionsMinimized(false);
    showToast(t('app.toastNewNet'));
  }, [commitProject, showToast, t]);

  const handleSelect = useCallback(
    (target: SelectionTarget, openPanel: SelectOpenPanel = false) => {
      setSelection(target);
      if (openPanel === 'instructions') {
        setActiveTab('instructions');
        setIsInstructionsMinimized(false);
      } else if (openPanel === 'edit' || (openPanel === true && target.nodeId)) {
        setActiveTab('edit');
        setIsEditMinimized(false);
      }
    },
    []
  );

  const handleOpenSiemensRules = useCallback((networkId: string, ruleId?: string) => {
    setSelection({ networkId, nodeId: null });
    navSeqRef.current += 1;
    setFocusRuleTarget({ networkId, ruleId, seq: navSeqRef.current });
    setMenuSection('rules');
    setMenuView('sheet');
  }, []);

  const handleJumpToBlockingIssue = useCallback(
    (issue: { id: string; networkId: string; nodeId?: string }) => {
      focusProblemNetwork(issue.networkId, issue.nodeId);
      navSeqRef.current += 1;
      setFocusRuleTarget({
        networkId: issue.networkId,
        ruleId: issue.id,
        seq: navSeqRef.current,
      });
      setMenuSection('rules');
      setMenuView('sheet');
    },
    [focusProblemNetwork]
  );

  const handleToolbarAction = useCallback(
    (action: ToolbarAction) => {
      if (!selectedNetwork) return;

      const pinTargetOwner = activeSelection.pinOwnerId ?? pinParentContext?.owner.id;
      const pinTargetName = activeSelection.pinName ?? pinParentContext?.pin;

      if (action.kind === 'F8_BRANCH') {
        const guard = checkF8BranchAllowed(networks, activeSelection);
        if (!guard.allowed) {
          showToast(
            guard.reason
              ? translatePlacementGuardReason(guard.reason, lang)
              : t('app.toastF8Blocked')
          );
          return;
        }
        let createdTarget: EmptyBranchTarget | null = null;
        commitProject((prev) => {
          const res = openBranchF8(prev.networks, activeSelection);
          createdTarget = res.emptyBranchTarget;
          return { ...prev, networks: res.networks };
        });
        if (createdTarget) {
          const target = createdTarget as EmptyBranchTarget;
          setSelection({
            networkId: activeSelection.networkId,
            nodeId: null,
            branchId: target.branchId,
            legIndex: target.legIndex,
            ...(pinTargetOwner && pinTargetName
              ? { pinOwnerId: pinTargetOwner, pinName: pinTargetName }
              : {}),
          });
          setActiveTab('instructions');
          setIsInstructionsMinimized(false);
          showToast(
            pinTargetName
              ? t('app.toastF8OpenPin', { pin: pinTargetName })
              : t('app.toastF8OpenMain')
          );
        }
        return;
      }

      if (action.kind === 'F9_CLOSE') {
        let didExtend = false;
        commitProject((prev) => {
          const res = extendBranchF9(prev.networks, activeSelection);
          didExtend = res.extended;
          return res.extended ? { ...prev, networks: res.networks } : prev;
        });
        showToast(
          didExtend
            ? t('app.toastF9Extended')
            : t('app.toastF9Hint')
        );
        return;
      }

      const guard = checkElementInsertAllowed(networks, activeSelection, action.type);
      if (!guard.allowed) {
        showToast(
          guard.reason
            ? translatePlacementGuardReason(guard.reason, lang)
            : t('app.toastInsertBlocked')
        );
        return;
      }

      // Insert element (auto-allocates next unused timer, counter, or edge bit)
      const newEl = createDefaultElement(action.type, networks);
      commitProject((prev) => ({
        ...prev,
        networks: insertNodeAtSelection(prev.networks, activeSelection, newEl, 'after'),
      }));
      setSelection({
        networkId: activeSelection.networkId,
        nodeId: newEl.id,
        ...(pinTargetOwner && pinTargetName
          ? { pinOwnerId: pinTargetOwner, pinName: pinTargetName }
          : {}),
      });
    },
    [selectedNetwork, activeSelection, pinParentContext, commitProject, showToast, networks, lang, t]
  );

  const handleAddParallelLeg = useCallback(
    (networkId: string, branchId: string) => {
      let createdTarget: EmptyBranchTarget | null = null;
      commitProject((prev) => {
        const res = addParallelLegToBranch(prev.networks, networkId, branchId);
        createdTarget = res.emptyBranchTarget;
        return { ...prev, networks: res.networks };
      });
      if (createdTarget) {
        const target = createdTarget as EmptyBranchTarget;
        const pinTargetOwner = activeSelection.pinOwnerId ?? pinParentContext?.owner.id;
        const pinTargetName = activeSelection.pinName ?? pinParentContext?.pin;
        setSelection({
          networkId,
          nodeId: null,
          branchId: target.branchId,
          legIndex: target.legIndex,
          ...(pinTargetOwner && pinTargetName
            ? { pinOwnerId: pinTargetOwner, pinName: pinTargetName }
            : {}),
        });
        setActiveTab('instructions');
        setIsInstructionsMinimized(false);
        showToast(t('app.toastEmptyLegAdded'));
      }
    },
    [activeSelection.pinOwnerId, activeSelection.pinName, pinParentContext, commitProject, showToast, t]
  );

  const handleCloseBranchAt = useCallback(
    (branchId: string, splitCount: number) => {
      let chosenLabel = t('app.toastChosenPoint');
      commitProject((prev) => {
        const nextNets = setBranchCloseTarget(
          prev.networks,
          activeSelection.networkId,
          branchId,
          splitCount
        );
        const updatedInfo = getBranchClosingOptions(
          nextNets,
          activeSelection.networkId,
          branchId
        );
        if (updatedInfo) {
          chosenLabel = translateBranchShortLabel(updatedInfo.currentLabel, lang);
        }
        return { ...prev, networks: nextNets };
      });
      showToast(t('app.toastBranchClosed', { label: chosenLabel }));
    },
    [activeSelection.networkId, commitProject, showToast, lang, t]
  );

  const handleUncloseBranch = useCallback(
    (branchId: string) => {
      commitProject((prev) => ({
        ...prev,
        networks: uncloseBranch(prev.networks, activeSelection.networkId, branchId),
      }));
      showToast(t('app.toastBranchUnclosed'));
    },
    [activeSelection.networkId, commitProject, showToast, t]
  );

  const handleSelectBoxPin = useCallback(
    (ownerId: string, pin: BoxPinKey | null) => {
      setSelection(
        pin
          ? {
              networkId: activeSelection.networkId,
              nodeId: ownerId,
              pinOwnerId: ownerId,
              pinName: pin,
            }
          : {
              networkId: activeSelection.networkId,
              nodeId: ownerId,
            }
      );
    },
    [activeSelection.networkId]
  );

  const handleInsertIntoPin = useCallback(
    (type: ElementType) => {
      handleToolbarAction({ kind: 'ELEMENT', type });
    },
    [handleToolbarAction]
  );

  const handleClearBoxPin = useCallback(
    (ownerId: string, pin: BoxPinKey) => {
      commitProject((prev) => ({
        ...prev,
        networks: clearBoxPinRow(prev.networks, activeSelection.networkId, ownerId, pin),
      }));
      setSelection({
        networkId: activeSelection.networkId,
        nodeId: ownerId,
        pinOwnerId: ownerId,
        pinName: pin,
      });
      showToast(t('app.toastClearedPin', { pin }));
    },
    [activeSelection.networkId, commitProject, showToast, t]
  );

  const handleOpenInstructionsForPin = useCallback(() => {
    setActiveTab('instructions');
    setIsInstructionsMinimized(false);
  }, []);

  const handleSelectChildInPin = useCallback(
    (childId: string, ownerId: string, pin: BoxPinKey) => {
      setSelection({
        networkId: activeSelection.networkId,
        nodeId: childId,
        pinOwnerId: ownerId,
        pinName: pin,
      });
    },
    [activeSelection.networkId]
  );

  const handleUpdateElement = useCallback(
    (patch: Partial<ElementNode>) => {
      if (!activeSelection.nodeId) return;
      const targetEl = findElementById(
        networks,
        activeSelection.networkId,
        activeSelection.nodeId
      );
      if (targetEl) {
        const guard = checkElementUpdateAllowed(targetEl, patch);
        if (!guard.allowed) {
          showToast(
            guard.reason
              ? translatePlacementGuardReason(guard.reason, lang)
              : t('app.toastUpdateBlocked')
          );
          return;
        }
      }
      commitProject((prev) => ({
        ...prev,
        networks: updateElementById(
          prev.networks,
          activeSelection.networkId,
          activeSelection.nodeId!,
          patch
        ),
      }));
    },
    [activeSelection, networks, showToast, commitProject, lang, t]
  );

  const handleDeleteElement = useCallback(() => {
    if (!activeSelection.nodeId) return;
    commitProject((prev) => ({
      ...prev,
      networks: deleteNodeById(
        prev.networks,
        activeSelection.networkId,
        activeSelection.nodeId!
      ),
    }));
    if (pinParentContext) {
      setSelection({
        networkId: activeSelection.networkId,
        nodeId: pinParentContext.owner.id,
        pinOwnerId: pinParentContext.owner.id,
        pinName: pinParentContext.pin,
      });
    } else {
      setSelection({ networkId: activeSelection.networkId, nodeId: null });
    }
    showToast(t('app.toastElementDeleted'));
  }, [activeSelection, pinParentContext, commitProject, showToast, t]);

  const handleDeleteEmptyBranchLeg = useCallback(() => {
    if (!selectedEmptyBranch) return;
    commitProject((prev) => ({
      ...prev,
      networks: deleteBranchLeg(
        prev.networks,
        activeSelection.networkId,
        selectedEmptyBranch.branchId,
        selectedEmptyBranch.legIndex
      ),
    }));
    if (selectedEmptyBranch.pinOwner && selectedEmptyBranch.pinName) {
      setSelection({
        networkId: activeSelection.networkId,
        nodeId: selectedEmptyBranch.pinOwner.id,
        pinOwnerId: selectedEmptyBranch.pinOwner.id,
        pinName: selectedEmptyBranch.pinName,
      });
    } else {
      setSelection({ networkId: activeSelection.networkId, nodeId: null });
    }
    showToast(t('app.toastEmptyBranchDeleted'));
  }, [selectedEmptyBranch, activeSelection.networkId, commitProject, showToast, t]);

  const handleDeleteBranch = useCallback(
    (branchId: string) => {
      const pinCtx = findPinContext(networks, activeSelection.networkId, branchId);
      commitProject((prev) => ({
        ...prev,
        networks: deleteBranchById(prev.networks, activeSelection.networkId, branchId),
      }));
      if (pinCtx) {
        setSelection({
          networkId: activeSelection.networkId,
          nodeId: pinCtx.owner.id,
          pinOwnerId: pinCtx.owner.id,
          pinName: pinCtx.pin,
        });
      } else {
        setSelection({ networkId: activeSelection.networkId, nodeId: null });
      }
      showToast(t('app.toastBranchDeleted'));
    },
    [networks, activeSelection.networkId, commitProject, showToast, t]
  );

  const handleDeleteChildInPin = useCallback(
    (childId: string, ownerId: string, pin: BoxPinKey) => {
      commitProject((prev) => ({
        ...prev,
        networks: deleteNodeById(prev.networks, activeSelection.networkId, childId),
      }));
      setSelection({
        networkId: activeSelection.networkId,
        nodeId: ownerId,
        pinOwnerId: ownerId,
        pinName: pin,
      });
      showToast(t('app.toastElementDeleted'));
    },
    [activeSelection.networkId, commitProject, showToast, t]
  );

  const handleMoveElement = useCallback(
    (dir: 'left' | 'right') => {
      if (!activeSelection.nodeId) return;
      commitProject((prev) => ({
        ...prev,
        networks: moveNodeInSeries(
          prev.networks,
          activeSelection.networkId,
          activeSelection.nodeId!,
          dir
        ),
      }));
    },
    [activeSelection, commitProject]
  );

  const handleUpdateSymbol = useCallback(
    (addr: string, label: string) => {
      commitProject((prev) => ({
        ...prev,
        symbols: { ...prev.symbols, [addr]: label },
      }));
    },
    [commitProject]
  );

  const handleUpdateNetwork = useCallback(
    (patch: { title?: string; comment?: string }) => {
      commitProject((prev) => ({
        ...prev,
        networks: prev.networks.map((n) =>
          n.id === activeSelection.networkId ? { ...n, ...patch } : n
        ),
      }));
    },
    [activeSelection.networkId, commitProject]
  );

  const handleMoveNetwork = useCallback(
    (dir: 'up' | 'down') => {
      commitProject((prev) => {
        const idx = prev.networks.findIndex((n) => n.id === activeSelection.networkId);
        if (idx === -1) return prev;
        const targetIdx = dir === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= prev.networks.length) return prev;
        const copy = [...prev.networks];
        const [item] = copy.splice(idx, 1);
        copy.splice(targetIdx, 0, item);
        return { ...prev, networks: copy };
      });
    },
    [activeSelection.networkId, commitProject]
  );

  const handleClearNetwork = useCallback(() => {
    commitProject((prev) => ({
      ...prev,
      networks: prev.networks.map((n) =>
        n.id === activeSelection.networkId ? { ...n, nodes: [] } : n
      ),
    }));
    setSelection({ networkId: activeSelection.networkId, nodeId: null });
    showToast(t('app.toastRungCleared'));
  }, [activeSelection.networkId, commitProject, showToast, t]);

  const handleRequestDeleteNetwork = useCallback(
    (networkId: string) => {
      if (networks.length <= 1) {
        showToast(t('app.toastMinOneNetwork'));
        return;
      }
      setPendingDeleteNetworkId(networkId);
    },
    [networks.length, showToast, t]
  );

  const handleConfirmDeleteNetwork = useCallback(() => {
    if (!pendingDeleteNetworkId || networks.length <= 1) {
      setPendingDeleteNetworkId(null);
      return;
    }
    const delIdx = networks.findIndex((n) => n.id === pendingDeleteNetworkId);
    const nextNets = deleteNetworkById(networks, pendingDeleteNetworkId);
    commitProject((prev) => ({
      ...prev,
      networks: deleteNetworkById(prev.networks, pendingDeleteNetworkId),
    }));
    if (activeSelection.networkId === pendingDeleteNetworkId) {
      const fallbackIdx = Math.min(Math.max(0, delIdx), nextNets.length - 1);
      setSelection({ networkId: nextNets[fallbackIdx]?.id ?? '', nodeId: null });
    }
    setPendingDeleteNetworkId(null);
    showToast(t('app.toastNetworkDeleted'));
  }, [pendingDeleteNetworkId, networks, activeSelection.networkId, commitProject, showToast, t]);

  const pendingDeleteNetworkInfo = useMemo(() => {
    if (!pendingDeleteNetworkId) return null;
    const idx = networks.findIndex((n) => n.id === pendingDeleteNetworkId);
    if (idx === -1) return null;
    const net = networks[idx];
    return {
      id: net.id,
      index: idx,
      title: localizeNetworkTitle(net.title, idx + 1, lang),
    };
  }, [pendingDeleteNetworkId, networks, lang]);

  // I/O Rack direct handlers (update memory immediately & re-scan synchronously)
  const handleSetInput = useCallback(
    (addr: string, value: boolean) => {
      const prevMem = memoryRef.current;
      const next = cloneMemory(prevMem);
      next.inputs[addr] = value;
      memoryRef.current = next;
      if ((isRunningRef.current || isStepActiveRef.current) && hasVipRef.current) {
        appendIoTransitions(
          prevMem,
          next,
          isRunningRef.current ? 'run' : 'step',
          symbolsRef.current
        );
      }
      runScanStep(0, isStepActiveRef.current && !isRunningRef.current);
    },
    [appendIoTransitions, runScanStep]
  );

  const handleToggleInput = useCallback(
    (addr: string) => {
      const prevMem = memoryRef.current;
      const next = cloneMemory(prevMem);
      next.inputs[addr] = !next.inputs[addr];
      memoryRef.current = next;
      if ((isRunningRef.current || isStepActiveRef.current) && hasVipRef.current) {
        appendIoTransitions(
          prevMem,
          next,
          isRunningRef.current ? 'run' : 'step',
          symbolsRef.current
        );
      }
      runScanStep(0, isStepActiveRef.current && !isRunningRef.current);
    },
    [appendIoTransitions, runScanStep]
  );

  const handleToggleMarker = useCallback(
    (addr: string) => {
      const next = cloneMemory(memoryRef.current);
      next.markers[addr] = !next.markers[addr];
      memoryRef.current = next;
      runScanStep(0, isStepActiveRef.current && !isRunningRef.current);
    },
    [runScanStep]
  );

  const handleSetWord = useCallback(
    (wordAddr: string, value: number) => {
      const next = cloneMemory(memoryRef.current);
      next.words[wordAddr] = value;
      memoryRef.current = next;
      runScanStep(0, isStepActiveRef.current && !isRunningRef.current);
    },
    [runScanStep]
  );

  const handleSetAI0 = useCallback(
    (value: number) => {
      const next = cloneMemory(memoryRef.current);
      next.ai0 = value;
      memoryRef.current = next;
      runScanStep(0, isStepActiveRef.current && !isRunningRef.current);
    },
    [runScanStep]
  );

  // --- ESP32 hardware (Remote I/O): board inputs drive I0.0..I0.7, analog AI -> PIW0/PIW2 ---
  const handleHardwareInputs = useCallback(
    (inputs: boolean[]) => {
      const next = cloneMemory(memoryRef.current);
      inputs.slice(0, 8).forEach((v, idx) => {
        next.inputs[`I0.${idx}`] = Boolean(v);
      });
      memoryRef.current = next;
      runScanStep(0, isStepActiveRef.current && !isRunningRef.current);
    },
    [runScanStep]
  );

  const handleHardwareAi = useCallback(
    (aiRaw: [number, number]) => {
      const next = cloneMemory(memoryRef.current);
      setAnalogInput(next, 'PIW0', aiRaw[0] ?? 0);
      setAnalogInput(next, 'PIW2', aiRaw[1] ?? 0);
      memoryRef.current = next;
      runScanStep(0, isStepActiveRef.current && !isRunningRef.current);
    },
    [runScanStep]
  );

  const handleSetAnalogChannel = useCallback(
    (channel: string, raw: number) => {
      const next = cloneMemory(memoryRef.current);
      setAnalogInput(next, channel, raw);
      memoryRef.current = next;
      runScanStep(0, isStepActiveRef.current && !isRunningRef.current);
    },
    [runScanStep]
  );

  // --- Phone/browser back: unified back-stack (see utils/backStack) ---
  // Every minimize-able panel registers as a layer; one back press
  // minimizes/closes only the topmost open layer.
  useBackLayer(Boolean(pendingDeleteNetworkId), () => setPendingDeleteNetworkId(null), BACK_PRIORITY.dialog);
  useBackLayer(activeTab === 'instructions' && !isInstructionsMinimized, () => setIsInstructionsMinimized(true), BACK_PRIORITY.panel);
  useBackLayer(activeTab === 'io' && !isIOMinimized, () => setIsIOMinimized(true), BACK_PRIORITY.panel);
  useBackLayer(activeTab === 'edit' && !isEditMinimized, () => setIsEditMinimized(true), BACK_PRIORITY.panel);
  useBackLayer(menuView !== 'closed', () => setMenuView('closed'), BACK_PRIORITY.panel);
  // Fallback when nothing is open: ESP32/other tabs return to I/O;
  // at I/O root return false so the caller goes to projects / exits.
  const tabRef = useRef(activeTab);
  tabRef.current = activeTab;
  useEffect(() => {
    setBackFallback(() => {
      if (tabRef.current !== 'io') {
        setActiveTab('io');
        setIsIOMinimized(false);
        return true;
      }
      return false;
    });
    return () => setBackFallback(null);
  }, []);

  const handleResetIO = useCallback(() => {
    isStepActiveRef.current = false;
    setIsStepActive(false);
    memoryRef.current = createInitialMemory();
    runScanStep(0);
    showToast(t('app.toastResetIo'));
  }, [runScanStep, showToast, t]);

  const handleAddCustomIO = useCallback(
    (addr: string) => {
      commitProject((prev) => {
        const current = prev.customIO ?? [];
        if (current.includes(addr)) return prev;
        return {
          ...prev,
          customIO: [...current, addr],
        };
      });
      showToast(t('app.toastAddedIo', { addr }));
    },
    [commitProject, showToast, t]
  );

  const handleRemoveCustomIO = useCallback(
    (addr: string) => {
      commitProject((prev) => {
        const next = (prev.customIO ?? []).filter((a) => a !== addr);
        return {
          ...prev,
          customIO: next.length > 0 ? next : undefined,
        };
      });
      showToast(t('app.toastRemovedIo', { addr }));
    },
    [commitProject, showToast, t]
  );

  const handleLoadPreset = useCallback(
    (preset: PresetProgram) => {
      const clonedNets = migrateNetworks(structuredClone(preset.networks));
      commitProject(() => ({
        networks: clonedNets,
        symbols: { ...preset.symbols },
        words: preset.words ? { ...preset.words } : undefined,
      }));
      memoryRef.current = createInitialMemory(preset.words);
      setSelection({ networkId: clonedNets[0]?.id ?? '', nodeId: null });
      setActiveTab('io');
      setIsIOMinimized(false);
      const presetCopy = getPresetCopy(preset.id, preset.name, preset.summary, lang);
      showToast(t('app.toastLoadedPreset', { name: presetCopy.name }));
    },
    [commitProject, showToast, lang, t]
  );

  const handleAiCircuit = useCallback(async (prompt: string, constraints?: any, context?: any, requestId?: string) => {
    // A recovered/late AI result may ONLY apply to the project+chat that
    // asked for it — never to whatever project is currently open.
    if (!context?.projectId || context.projectId !== project.id) return { ok: false, error: 'AI result belongs to another project; not applied.' };
    const r = await onAiCircuitRequest(prompt, constraints, context, requestId);
    if (!r.ok || !r.circuit?.networks) return r;
    try { window.localStorage.setItem('vara-project-backup-v1:' + username + ':' + project.id, JSON.stringify({ at: Date.now(), networks: networksRef.current, symbols: symbolsRef.current })); } catch { /* backup best-effort */ }
    const clonedNets = migrateNetworks(structuredClone(r.circuit.networks));
    commitProject(() => ({ networks: clonedNets, symbols: { ...(r.circuit.symbols || {}) } }));
    memoryRef.current = createInitialMemory();
    setSelection({ networkId: clonedNets[0]?.id ?? '', nodeId: null });
    setActiveTab('io'); setIsIOMinimized(false);
    showToast(r.circuit.name || t('menu.tab.ai'));
    return r;
  }, [onAiCircuitRequest, commitProject, showToast, t, project.id, username]);

  const handleLoadAiVersion = useCallback((circuit: any) => {
    if (!circuit?.networks) return;
    const clonedNets = migrateNetworks(structuredClone(circuit.networks));
    commitProject(() => ({ networks: clonedNets, symbols: { ...(circuit.symbols || {}) } }));
    memoryRef.current = createInitialMemory();
    setSelection({ networkId: clonedNets[0]?.id ?? '', nodeId: null });
    setActiveTab('io'); setIsIOMinimized(false);
    showToast(circuit.name || t('menu.tab.ai'));
  }, [commitProject, showToast, t]);

  const formatNativeDirLabel = useCallback(
    (dir?: NativeSaveDirectory): string => {
      if (dir === 'Cache') return t('app.exportDirCache');
      if (dir === 'Data') return t('app.exportDirData');
      return t('app.exportDirDocuments');
    },
    [t]
  );

  // --- HMI operator panel (VIP section in the menu drawer) ---
  // Panel layout is stored per project in localStorage; runtime writes
  // accept I/M/word tags only. Q outputs are never forced from the HMI
  // (with ESP32 hardware a forced Q could drive a real pin).
  const [hmiProject, setHmiProject] = useState<any>(() => {
    try {
      const raw = window.localStorage.getItem('vara-hmi-v1:' + project.id);
      if (raw) return JSON.parse(raw);
    } catch { /* fall through to default */ }
    return null;
  });
  useEffect(() => {
    let cancelled = false;
    if (hmiProject) return;
    void import('./hmi/hmiTypes').then((m) => {
      if (!cancelled) setHmiProject(m.createDefaultHmiProject());
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const handleChangeHmiProject = useCallback(
    (h: any) => {
      setHmiProject(h);
      try {
        window.localStorage.setItem('vara-hmi-v1:' + project.id, JSON.stringify(h));
      } catch { /* storage best-effort */ }
    },
    [project.id]
  );
  const hmiTagValues = useMemo(() => {
    const mem = evaluation.memory;
    const values: Record<string, number | boolean> = {};
    for (const [k, v] of Object.entries(mem.inputs)) values[k] = Boolean(v);
    for (const [k, v] of Object.entries(mem.outputs)) values[k] = Boolean(v);
    for (const [k, v] of Object.entries(mem.markers)) values[k] = Boolean(v);
    for (const [k, v] of Object.entries(mem.words)) values[k] = Number(v);
    values['PIW0'] = mem.ai0;
    return values;
  }, [evaluation.memory]);
  const handleHmiTagWrite = useCallback(
    (tag: string, value: number | boolean) => {
      const addr = tag.trim().toUpperCase().replace(/\s+/g, '');
      const next = cloneMemory(memoryRef.current);
      if (/^I\d+\.\d+$/.test(addr)) {
        next.inputs[addr] = Boolean(value);
      } else if (/^M\d+\.\d+$/.test(addr)) {
        next.markers[addr] = Boolean(value);
      } else if (/^(MW|MD|MB)\d+$/.test(addr)) {
        next.words[addr] = Number(value);
      } else {
        // Q/PQ and anything else: never forced from the HMI.
        return;
      }
      memoryRef.current = next;
      runScanStep(0, isStepActiveRef.current && !isRunningRef.current);
    },
    [runScanStep]
  );

  // VIP exports are verified against the server (GET /api/entitlement)
  // every time: local VIP/trial state is display only, so a tampered
  // localStorage cannot unlock exports. Offline aborts the export with a
  // message; free features are unaffected.
  const verifyVipExport = useCallback(
    async (reason: string): Promise<boolean> => {
      const result = await onVerifyVipExport();
      if (result === 'ok') return true;
      if (result === 'offline') {
        showToast(t('app.exportOfflineVerify'), 5200);
      } else {
        onOpenUpgrade(reason);
      }
      return false;
    },
    [onVerifyVipExport, onOpenUpgrade, showToast, t]
  );

  const handleExportJSON = useCallback(async () => {
    if (!(await verifyVipExport(t('app.vipJsonReason')))) return;
    const payload: ProjectSnapshot = {
      ...history.present,
      words: { ...memoryRef.current.words },
    };
    const filename = 'simatic-lad-project.json';
    const content = JSON.stringify(payload, null, 2);
    const ltrName = isolateLtr(filename);

    void saveTextFile({
      filename,
      content,
      mimeType: 'application/json',
      shareTitle: filename,
      shareText: filename,
      shareDialogTitle: t('app.shareDialogTitle', { filename: ltrName }),
    })
      .then((res) => {
        if (res.method === 'native') {
          const dir = formatNativeDirLabel(res.directory);
          const msg = res.shareOpened
            ? t('app.toastExportNativeShare', { filename: ltrName, dir })
            : t('app.toastExportNativeSavedOnly', { filename: ltrName, dir });
          showToast(msg, 4800);
        } else {
          showToast(t('app.toastExportWeb', { filename: ltrName }), 4200);
        }
      })
      .catch((err: unknown) => {
        const reason = err instanceof Error ? err.message : String(err);
        showToast(t('app.toastExportFailed', { filename: ltrName, reason }), 5000);
      });
  }, [verifyVipExport, history.present, formatNativeDirLabel, showToast, t]);

  const handleImportJSON = useCallback(
    async (jsonText: string) => {
      if (!(await verifyVipExport(t('app.vipJsonReason')))) return;
      const raw = JSON.parse(jsonText);
      // Unknown legacy fields in the JSON are ignored by normalizeImportedProject.
      const imported = normalizeImportedProject(raw);
      commitProject(() => ({
        networks: imported.networks,
        symbols: imported.symbols || {},
        words: imported.words,
        customIO: imported.customIO,
      }));
      memoryRef.current = createInitialMemory(imported.words);
      setSelection({ networkId: imported.networks[0].id, nodeId: null });
      setActiveTab('io');
      setIsIOMinimized(false);
      showToast(t('app.toastImportedJson'));
    },
    [verifyVipExport, commitProject, showToast, t]
  );

  const handleExportPDF = useCallback(async () => {
    if (!(await verifyVipExport(t('app.vipPdfReason')))) return;
    const { exportProgramToPdf } = await import('./engine/exportUtils');
    exportProgramToPdf(project.name, networks, symbols);
    showToast(t('app.toastExportedPdf'));
  }, [verifyVipExport, project.name, networks, symbols, showToast, t]);

  const handleExportPNG = useCallback(async () => {
    if (!(await verifyVipExport(t('app.vipPngReason')))) return;
    const { exportLadderToPng } = await import('./engine/exportUtils');
    exportLadderToPng(
      project.name,
      networks,
      symbols,
      evaluation,
      isRunning || isStepActive
    );
    showToast(t('app.toastExportedPng'));
  }, [
    verifyVipExport,
    project.name,
    networks,
    symbols,
    evaluation,
    isRunning,
    isStepActive,
    showToast,
    t,
  ]);

  const handleExportAWL = useCallback(async () => {
    if (!(await verifyVipExport(t('app.vipAwlReason')))) return;
    const { generateAwlExport } = await import('./engine/awlExport');
    const result = generateAwlExport({
      name: project.name,
      networks,
      symbols,
    });
    const ltrName = isolateLtr(result.filename);
    const stlSuffix =
      result.stlNetworks.length > 0
        ? t('app.toastExportAwlStlSuffix', {
            list: result.stlNetworks.join(lang === 'fa' ? '، ' : ', '),
          })
        : '';

    void saveTextFile({
      filename: result.filename,
      content: result.content,
      mimeType: 'text/plain;charset=us-ascii',
      shareTitle: result.filename,
      shareText: result.filename,
      shareDialogTitle: t('app.shareDialogTitle', { filename: ltrName }),
    })
      .then((res) => {
        if (res.method === 'native') {
          const dir = formatNativeDirLabel(res.directory);
          const base = res.shareOpened
            ? t('app.toastExportNativeShare', { filename: ltrName, dir })
            : t('app.toastExportNativeSavedOnly', { filename: ltrName, dir });
          showToast(`${base}${stlSuffix}`, 5200);
        } else {
          const base = t('app.toastExportWeb', { filename: ltrName });
          showToast(`${base}${stlSuffix}`, 4600);
        }
      })
      .catch((err: unknown) => {
        const reason = err instanceof Error ? err.message : String(err);
        showToast(t('app.toastExportFailed', { filename: ltrName, reason }), 5200);
      });
  }, [
    verifyVipExport,
    project.name,
    networks,
    symbols,
    lang,
    formatNativeDirLabel,
    showToast,
    t,
  ]);

  const handleExportTIA = useCallback(
    async (kind: 'stl' | 'scl' | 'lad') => {
      const reasonKey =
        kind === 'scl'
          ? 'app.vipTiaSclReason'
          : kind === 'lad'
            ? 'app.vipTiaLadReason'
            : 'app.vipTiaReason';
      if (!(await verifyVipExport(t(reasonKey)))) return;
      const exportProject = { name: project.name, networks, symbols };
      const result =
        kind === 'scl'
          ? (await import('./engine/sclExport')).generateTiaSclExport(exportProject)
          : kind === 'lad'
            ? (await import('./engine/ladXmlExport')).generateTiaLadXmlExport(exportProject)
            : (await import('./engine/tiaExport')).generateTiaStlExport(exportProject);
      const ltrName = isolateLtr(result.filename);
      const unsupported =
        'unsupported' in result
          ? (result.unsupported as { network: number; message: string }[])
          : [];
      const warnList =
        unsupported.length > 0
          ? [...new Set(unsupported.map((u) => u.network))].sort((a, b) => a - b)
          : [];
      const suffix =
        warnList.length > 0
          ? t('app.toastExportWarnSuffix', {
              count: String(unsupported.length),
              list: warnList.join(lang === 'fa' ? '، ' : ', '),
            })
          : result.stlNetworks.length > 0
            ? t('app.toastExportAwlStlSuffix', {
                list: result.stlNetworks.join(lang === 'fa' ? '، ' : ', '),
              })
            : '';
      void saveTextFile({
        filename: result.filename,
        content: result.content,
        mimeType: kind === 'lad' ? 'application/xml;charset=utf-8' : 'text/plain;charset=us-ascii',
        shareTitle: result.filename,
        shareText: result.filename,
        shareDialogTitle: t('app.shareDialogTitle', { filename: ltrName }),
      })
        .then((res) => {
          if (res.method === 'native') {
            const dir = formatNativeDirLabel(res.directory);
            const base = res.shareOpened
              ? t('app.toastExportNativeShare', { filename: ltrName, dir })
              : t('app.toastExportNativeSavedOnly', { filename: ltrName, dir });
            showToast(`${base}${suffix}`, 5200);
          } else {
            const base = t('app.toastExportWeb', { filename: ltrName });
            showToast(`${base}${suffix}`, 4600);
          }
        })
        .catch((err: unknown) => {
          const reason = err instanceof Error ? err.message : String(err);
          showToast(t('app.toastExportFailed', { filename: ltrName, reason }), 5200);
        });
    },
    [verifyVipExport, project.name, networks, symbols, lang, formatNativeDirLabel, showToast, t],
  );

  // Keyboard shortcuts (F8 branch, F9 extend, Ctrl+Z/Y undo/redo, Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (inInput) return;
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        if (inInput) return;
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        handleToolbarAction({ kind: 'F8_BRANCH' });
        return;
      }
      if (e.key === 'F9') {
        e.preventDefault();
        handleToolbarAction({ kind: 'F9_CLOSE' });
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !inInput) {
        if (activeSelection.nodeId) {
          e.preventDefault();
          handleDeleteElement();
        } else if (selectedEmptyBranch) {
          e.preventDefault();
          handleDeleteEmptyBranchLeg();
        } else if (activeSelection.isBranchEnd && activeSelection.branchId) {
          e.preventDefault();
          handleDeleteBranch(activeSelection.branchId);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleToolbarAction,
    handleDeleteElement,
    handleDeleteEmptyBranchLeg,
    handleDeleteBranch,
    activeSelection.nodeId,
    activeSelection.isBranchEnd,
    activeSelection.branchId,
    selectedEmptyBranch,
  ]);

  const selectedLabel = useMemo(() => {
    if (!selectedNetwork) return 'OB1';

    if (selectedEmptyBranch) {
      if (selectedEmptyBranch.pinOwner && selectedEmptyBranch.pinName) {
        return `NW${selectedNetworkIndex + 1} · ${selectedEmptyBranch.pinOwner.type} ${selectedEmptyBranch.pinOwner.address} (${getBoxPinLabel(selectedEmptyBranch.pinOwner.type, selectedEmptyBranch.pinName)}) → ${t('app.emptyBranchWord')}`;
      }
      return `NW${selectedNetworkIndex + 1} → ${t('app.emptyBranchWord')}`;
    }
    if (activeSelection.isBranchEnd && activeBranchClosingInfo) {
      const stateLabel = activeBranchClosingInfo.isClosed
        ? t('app.closesWord', {
            label: translateBranchShortLabel(activeBranchClosingInfo.currentLabel, lang),
          })
        : t('app.openWord');
      return `NW${selectedNetworkIndex + 1} · ${t('app.branchLabel')} (${stateLabel})`;
    }
    if (selectedElement && activeBoxPin) {
      return `NW${selectedNetworkIndex + 1} · ${selectedElement.type} ${selectedElement.address} → ${t('app.pinSuffix', { label: getBoxPinLabel(selectedElement.type, activeBoxPin) })}`;
    }
    if (selectedElement && pinParentContext) {
      return `NW${selectedNetworkIndex + 1} · ${pinParentContext.owner.type} ${pinParentContext.owner.address} (${getBoxPinLabel(pinParentContext.owner.type, pinParentContext.pin)}) · ${selectedElement.type} ${selectedElement.address || selectedElement.edgeBit || ''}`.trim();
    }
    if (selectedElement) {
      return `NW${selectedNetworkIndex + 1} · ${selectedElement.type} ${selectedElement.address || selectedElement.edgeBit || ''}`.trim();
    }
    return `NW${selectedNetworkIndex + 1}`;
  }, [
    selectedNetwork,
    selectedNetworkIndex,
    selectedElement,
    selectedEmptyBranch,
    activeSelection.isBranchEnd,
    activeBranchClosingInfo,
    activeBoxPin,
    pinParentContext,
    lang,
    t,
  ]);

  return (
    <div className="w-full max-w-full h-[100dvh] overflow-hidden flex flex-col bg-[#131922] text-[#E8EAED]">
      {/* Top Bar: Profile + Back to Projects + Project Title + 4 controls (RUN, New Network, Undo, Redo) */}
      <TopBar
        isRunning={isRunning}
        blockingErrorCount={runGate.errorCount}
        blockingWarningCount={runGate.warningCount}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        projectName={project.name}
        username={username}
        hasVipAccess={hasVipAccess}
        onToggleRun={handleToggleRun}
        onNewNetwork={handleNewNetwork}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onBackToProjects={onBackToProjects}
        onOpenProfile={onOpenProfile}
        menuActive={menuView !== 'closed'}
        onOpenMenu={() =>
          setMenuView((prev) => (prev === 'drawer' ? 'closed' : 'drawer'))
        }
      />

      {/* Dismissible Siemens-rule issue banner blocking RUN until dismissed or fixed */}
      {runBlockedBannerVisible && formattedBlockingIssues.length > 0 && (
        <div
          role="alert"
          aria-live="assertive"
          className={`w-full shrink-0 bg-[#19212C] border-b px-2.5 sm:px-4 py-2 z-20 ${
            runGate.errorCount > 0 ? 'border-[#EF4444]/85' : 'border-amber-400/85'
          }`}
        >
          <div className="w-full max-w-6xl mx-auto space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {runGate.errorCount > 0 ? (
                  <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white leading-snug break-words">
                    {runBlockedReason === 'auto_stop'
                      ? t('app.runBlockedHeaderAutoStop')
                      : t('app.runBlockedHeaderTap')}
                  </div>
                  <div className="text-[10.5px] text-[#A7B0BC] leading-snug">
                    {t('app.tapIssueHint')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  dir="ltr"
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold tabular-nums border ${
                    runGate.errorCount > 0
                      ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-red-200'
                      : 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                  }`}
                >
                  {runGate.errorCount > 0 && runGate.warningCount > 0
                    ? `${runGate.errorCount}E · ${runGate.warningCount}W`
                    : runGate.errorCount > 0
                      ? `${runGate.errorCount}E`
                      : `${runGate.warningCount}W`}
                </span>
                <button
                  type="button"
                  onClick={() => setRunBlockedBannerVisible(false)}
                  aria-label={t('app.dismissErrorAria')}
                  className="min-h-[34px] min-w-[34px] rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="max-h-40 overflow-y-auto tia-scroll space-y-1.5">
              {formattedBlockingIssues.map((item) => {
                const isErr = item.severity === 'error';
                const GoIcon = lang === 'fa' ? ChevronLeft : ChevronRight;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleJumpToBlockingIssue(item)}
                    className={`w-full text-start rounded-md bg-[#131922] hover:bg-[#1E2733] border px-2.5 py-2 flex items-start justify-between gap-2 cursor-pointer transition-colors ${
                      isErr
                        ? 'border-[#EF4444]/45 hover:border-[#EF4444]/80'
                        : 'border-amber-500/45 hover:border-amber-400/80'
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {isErr ? (
                        <AlertCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="text-xs font-semibold text-white leading-snug break-words">
                            {item.headline}
                          </span>
                          <span
                            dir="ltr"
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold uppercase leading-none shrink-0 border ${
                              isErr
                                ? 'bg-[#EF4444]/15 border-[#EF4444]/45 text-red-200'
                                : 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                            }`}
                          >
                            {item.ruleCode}
                          </span>
                          <span
                            className={`text-[10px] font-semibold ${
                              isErr ? 'text-red-300' : 'text-amber-300'
                            }`}
                          >
                            {isErr ? t('app.severityError') : t('app.severityWarning')}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#A7B0BC] leading-snug break-words">
                          {item.message}
                        </p>
                      </div>
                    </div>
                    <GoIcon className="w-4 h-4 text-[#A7B0BC] shrink-0 mt-0.5" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Full-width Ladder Workspace (isolated horizontal scroll inside networks, zero page overflow) */}
      {activeTab !== 'hardware' && (
      <LadderView
        networks={networks}
        symbols={symbols}
        evaluation={evaluation}
        validationSummary={validationSummary}
        isRunning={isRunning || isStepActive}
        selection={activeSelection}
        highlightedNetworkId={highlightedNetworkId}
        scrollTarget={scrollTarget}
        theme={theme}
        onSelect={handleSelect}
        onAddParallelLeg={handleAddParallelLeg}
        onRequestDeleteNetwork={handleRequestDeleteNetwork}
        onOpenSiemensRules={handleOpenSiemensRules}
        onNewNetwork={handleNewNetwork}
      />
      )}

      {/* Transient non-blocking feedback banner */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-[82px] left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-24px)] px-3.5 py-2 rounded-lg bg-[#1E2733]/95 border border-[#3D4C5E] text-xs font-medium text-[#E8EAED] shadow-lg text-center leading-snug break-words"
        >
          {toast.msg}
        </div>
      )}

      {/* Immediate "Close branch / Connect to…" bar whenever an empty slot or unclosed branch is active while picking instructions */}
      {activeTab === 'instructions' &&
        !isInstructionsMinimized &&
        activeBranchClosingInfo &&
        (Boolean(selectedEmptyBranch) || !activeBranchClosingInfo.isClosed) && (
          <BranchClosePicker
            info={activeBranchClosingInfo}
            variant="compact"
            deleteLabel={t('inst.deleteBranch')}
            onCloseAt={handleCloseBranchAt}
            onUnclose={handleUncloseBranch}
            onDeleteBranch={(brId) =>
              selectedEmptyBranch ? handleDeleteEmptyBranchLeg() : handleDeleteBranch(brId)
            }
          />
        )}

      {/* Active Contextual Panel above Bottom Navigation */}
      {activeTab === 'instructions' && (
        <InstructionToolbar
          onTrigger={handleToolbarAction}
          selectedLabel={selectedLabel}
          f9Applicable={f9Applicable}
          deleteLabel={t('inst.deleteBranch')}
          isMinimized={isInstructionsMinimized}
          onToggleMinimize={() => setIsInstructionsMinimized((prev) => !prev)}
          onDeleteSelected={
            selectedEmptyBranch
              ? handleDeleteEmptyBranchLeg
              : activeSelection.isBranchEnd && activeSelection.branchId
                ? () => handleDeleteBranch(activeSelection.branchId!)
                : undefined
          }
        />
      )}

      {activeTab === 'io' && (
        <IORack
          memory={evaluation.memory}
          symbols={symbols}
          programBitAddresses={programBitAddresses}
          customIO={customIO}
          isRunning={isRunning || isStepActive}
          switchMode={switchMode}
          isMinimized={isIOMinimized}
          onToggleMinimize={() => setIsIOMinimized((prev) => !prev)}
          onChangeSwitchMode={setSwitchMode}
          onSetInput={handleSetInput}
          onToggleInput={handleToggleInput}
          onToggleMarker={handleToggleMarker}
          onSetWord={handleSetWord}
          onSetAI0={handleSetAI0}
          onSetAnalogChannel={handleSetAnalogChannel}
          onAddCustomIO={handleAddCustomIO}
          onRemoveCustomIO={handleRemoveCustomIO}
        />
      )}

      {activeTab === 'edit' && (
        <Suspense fallback={<PanelFallback />}>
        <EditDrawer
          selectedNetwork={selectedNetwork}
          selectedNetworkIndex={selectedNetworkIndex}
          totalNetworks={networks.length}
          selectedElement={selectedElement}
          selectedEmptyBranch={selectedEmptyBranch}
          isBranchEndSelected={Boolean(activeSelection.isBranchEnd)}
          activeBranchClosingInfo={activeBranchClosingInfo}
          parentBranchId={parentBranchId}
          activeBoxPin={activeBoxPin}
          pinParentContext={pinParentContext}
          symbols={symbols}
          onUpdateElement={handleUpdateElement}
          onDeleteElement={handleDeleteElement}
          onDeleteEmptyBranchLeg={handleDeleteEmptyBranchLeg}
          onDeleteBranch={handleDeleteBranch}
          onDeleteChildInPin={handleDeleteChildInPin}
          onMoveElement={handleMoveElement}
          onOpenBranchF8={() => handleToolbarAction({ kind: 'F8_BRANCH' })}
          onAddParallelLeg={(brId) =>
            handleAddParallelLeg(activeSelection.networkId, brId)
          }
          onExtendBranchF9={() => handleToolbarAction({ kind: 'F9_CLOSE' })}
          f9Applicable={f9Applicable}
          onCloseBranchAt={handleCloseBranchAt}
          onUncloseBranch={handleUncloseBranch}
          onSelectBoxPin={handleSelectBoxPin}
          onInsertIntoPin={handleInsertIntoPin}
          onClearBoxPin={handleClearBoxPin}
          onOpenInstructionsForPin={handleOpenInstructionsForPin}
          onSelectChildInPin={handleSelectChildInPin}
          onUpdateSymbol={handleUpdateSymbol}
          onUpdateNetwork={handleUpdateNetwork}
          onMoveNetwork={handleMoveNetwork}
          onClearNetwork={handleClearNetwork}
          onDeleteNetwork={() => handleRequestDeleteNetwork(activeSelection.networkId)}
          isMinimized={isEditMinimized}
          onToggleMinimize={() => setIsEditMinimized((prev) => !prev)}
        />
        </Suspense>
      )}

      {menuView !== 'closed' && (
        <Suspense fallback={<PanelFallback />}>
        <MenuDrawer
          projectId={project.id}
        projectName={project.name}
          networks={networks}
          symbols={symbols}
          validationSummary={validationSummary}
          scanIntervalMs={scanIntervalMs}
          theme={theme}
          section={menuSection}
          onChangeSection={setMenuSection}
          focusRuleTarget={focusRuleTarget}
          onSelectNetwork={(netId) => focusProblemNetwork(netId, null)}
          onChangeScanInterval={setScanIntervalMs}
          onChangeTheme={setTheme}
          onLoadPreset={handleLoadPreset}
          onCreateProjectFromTemplate={onCreateProjectFromTemplate}
          onUpdateSymbol={handleUpdateSymbol}
          onResetIO={handleResetIO}
          onExportJSON={handleExportJSON}
          onImportJSON={handleImportJSON}
          onExportPDF={handleExportPDF}
          onExportPNG={handleExportPNG}
          onExportAWL={handleExportAWL}
          onExportTIA={handleExportTIA}
          hmiProject={hmiProject ?? { version: 1, screens: [], alarms: [], recipes: [] }}
          onChangeHmiProject={handleChangeHmiProject}
          hmiTagValues={hmiTagValues}
          onHmiTagWrite={handleHmiTagWrite}
          isRunning={isRunning}
          simSpeed={effectiveSimSpeed}
          onChangeSimSpeed={(spd) => {
            if (!hasVipAccess) {
              onOpenUpgrade(t('app.vipSpeedReason'));
              return;
            }
            setSimSpeed(spd);
          }}
          onStepScan={handleStepScan}
          scanCount={scanCount}
          ioHistory={ioHistory}
          onClearIoHistory={() => setIoHistory([])}
          username={username}
          isVip={hasVipAccess}
          canUseAi={canUseAi}
          vipStatus={vipStatus}
          onOpenUpgrade={onOpenUpgrade}
          onStartTrial={onStartTrial}
          onVerifyVipExport={onVerifyVipExport}
          onAiCircuit={handleAiCircuit}
          onAiFeedback={onAiFeedbackRequest}
          onLoadAiVersion={handleLoadAiVersion}
          onBackToProjects={onBackToProjects}
          onOpenHardware={() => { setMenuView('closed'); handleSelectTab('hardware'); }}
          hardwareLocked={!canOpenTab('hardware', hasVipAccess, isBuiltinAdmin, username)}
          view={menuView}
          onClose={() => setMenuView('closed')}
          onOpenSection={(nextSection) => {
            if (nextSection === 'ai' && !canUseAi) {
              onOpenUpgrade(t('vip.aiLockReason'));
              return;
            }
            setMenuSection(nextSection);
            setMenuView('sheet');
          }}
        />
        </Suspense>
      )}

      {/* ESP32 hardware section: mounted on first visit, then kept mounted
          (hidden) so the board connection survives tab switches */}
      <div className={activeTab === 'hardware' && canOpenTab('hardware', hasVipAccess, isBuiltinAdmin, username) ? 'flex-1 min-h-0 overflow-y-auto bg-[#131922]' : 'hidden'}>
        {hardwareMounted && (
        <Suspense fallback={<ScreenFallback />}>
        <HardwareScreen
          lang={lang}
          isRunning={isRunning || isStepActive}
          qOutputs={hardwareQOutputs}
          onInputsChange={handleHardwareInputs}
          onAiChange={handleHardwareAi}
          onConnectionChange={setHardwareConnected}
        />
        </Suspense>
        )}
      </div>

      {/* Bottom Navigation: Instructions / I/O / Edit (ESP32 lives in the side menu drawer) */}
      <BottomNav
        activeTab={menuView === 'sheet' && menuSection === 'ai' ? 'ai' : activeTab}
        aiLocked={!canUseAi}
        onSelectTab={(tab) => {
          if (tab === 'ai') {
            if (!canUseAi) { onOpenUpgrade(t('vip.aiLockReason')); return; }
            setMenuSection('ai'); setMenuView('sheet'); return;
          }
          setMenuView('closed');
          handleSelectTab(tab);
        }}
        hasElementSelected={Boolean(
          selectedElement || selectedEmptyBranch || activeSelection.isBranchEnd
        )}
      />

      {/* Confirm Delete Network Modal (mandatory confirm step before deleting any network) */}
      {pendingDeleteNetworkInfo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-network-dialog-title"
          onClick={() => setPendingDeleteNetworkId(null)}
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl bg-[#1E2733] border border-[#2B3644] shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#2B3644] border border-[#3D4C5E] text-[#E8EAED] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3
                  id="delete-network-dialog-title"
                  className="text-sm font-bold text-white"
                >
                  {t('app.deleteNetTitle', { index: pendingDeleteNetworkInfo.index + 1 })}
                </h3>
                <p className="text-xs font-mono text-[#E8EAED] mt-0.5 break-words">
                  NW {pendingDeleteNetworkInfo.index + 1} · {pendingDeleteNetworkInfo.title}
                </p>
              </div>
            </div>

            <p className="text-xs text-[#A7B0BC] leading-relaxed">
              {t('app.deleteNetBody')}
            </p>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteNetworkId(null)}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold cursor-pointer"
              >
                {t('projects.cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteNetwork}
                className="delete-button flex-1 min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>{t('edit.deleteNetwork')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const { lang, hasChosenLanguage, t } = useI18n();
  // App-wide dark/light theme, switched from Profile and persisted.
  const [appTheme, setAppTheme] = useState<SchematicTheme>(() => {
    try {
      return window.localStorage.getItem('simatic-app-theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  useEffect(() => {
    document.documentElement.dataset.appTheme = appTheme;
    try {
      window.localStorage.setItem('simatic-app-theme', appTheme);
    } catch {
      /* storage unavailable: theme still applies for this session */
    }
  }, [appTheme]);
  // Always show VARA splash on every fresh load.
  const [showSplash, setShowSplash] = useState<boolean>(true);
  // First-run permissions gate (native APK only): the user grants
  // notifications/files themselves before reaching login. Shown once.
  const [showPermissions, setShowPermissions] = useState<boolean>(
    () => Capacitor.isNativePlatform() && !permissionsAccepted()
  );
  // Restore persisted non-password session from localStorage until the user presses Log out.
  const [authSession, setAuthSession] = useState<AuthSession | null>(() => loadAuthSession());
  // Per-account saved projects loaded for the signed-in account and cleared on logout.
  const [projects, setProjects] = useState<SavedProjectRecord[]>(() =>
    authSession ? loadSavedProjects(authSession.accountKey) : []
  );
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  // Pending Vara build after a preview/app reload: reopen the last project
  // (workspace then opens the AI sheet) so recovery runs without the user
  // having to hunt for the AI section; otherwise the result is lost.
  const pendingReopenRef = useRef(false);
  useEffect(() => {
    if (pendingReopenRef.current || !authSession || activeProjectId || projects.length === 0) return;
    if (!(authSession.isBuiltinAdmin || authSession.status === 'admin' || authSession.isVip)) return;
    let pendingProjectId: string | null = null;
    try {
      const pp = JSON.parse(window.localStorage.getItem('vara-ai-pending-v1:' + authSession.username) || 'null');
      pendingProjectId = typeof pp?.projectId === 'string' ? pp.projectId : null;
    } catch { return; }
    // Legacy/unbound pending (no projectId) is never applied anywhere.
    if (!pendingProjectId || !projects.some((pr) => pr.id === pendingProjectId)) return;
    pendingReopenRef.current = true;
    setActiveProjectId(pendingProjectId);
  }, [authSession, activeProjectId, projects]);
  const [showProfile, setShowProfile] = useState<boolean>(false);
  const [vipClockMs, setVipClockMs] = useState<number>(() => Date.now());
  // Server entitlement (GET /api/entitlement): authority for VIP/trial
  // display once fetched. Null until the server answers (or offline), in
  // which case vipStatus falls back to the local display cache.
  const [serverEntitlement, setServerEntitlement] =
    useState<ServerEntitlement | null>(null);
  const [upgradeModal, setUpgradeModal] = useState<{
    open: boolean;
    reason: string | null;
  }>({ open: false, reason: null });

  const accountKey = authSession?.accountKey ?? null;

  // Cloud project sync: after login and whenever projects change (debounced),
  // local projects go to the server and server projects come back merged.
  // Local data is never dropped; offline sync simply does nothing.
  const syncInFlightRef = useRef(false);
  const lastSyncedRef = useRef<string>('');
  useEffect(() => {
    const token = authSession?.token;
    if (!accountKey || !token || token.startsWith('local_') || token.startsWith('offline_')) return;
    const fingerprint = projects.map((p) => `${p.id}:${p.updatedAt}`).join('|');
    if (fingerprint === lastSyncedRef.current) return;
    const timer = window.setTimeout(() => {
      if (syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      void syncProjects({ accountKey, token, localProjects: projects, apiUrl })
        .then((merged) => {
          if (merged) {
            lastSyncedRef.current = merged.map((p) => `${p.id}:${p.updatedAt}`).join('|');
            setProjects(merged);
          }
        })
        .finally(() => { syncInFlightRef.current = false; });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [accountKey, authSession?.token, projects]);

  useEffect(() => {
    preloadOnIdle([
      () => import('./components/ProjectsScreen'),
      () => import('./components/ProfileScreen'),
    ]);
  }, []);

  const applyEntitlement = useCallback(
    (forAccountKey: string, entitlement: ServerEntitlement) => {
      setServerEntitlement(entitlement);
      cacheServerTrial(
        forAccountKey,
        entitlement.trialStartedAt != null && entitlement.trialExpiresAt != null
          ? {
              startedAt: entitlement.trialStartedAt,
              expiresAt: entitlement.trialExpiresAt,
            }
          : null
      );
      setVipClockMs(Date.now());
    },
    []
  );

  const vipStatus = useMemo(() => {
    if (!authSession) return null;
    if (serverEntitlement) {
      return getVipAccessStatus(
        authSession.accountKey,
        serverEntitlement.isVip,
        vipClockMs,
        serverEntitlement.trialStartedAt != null &&
          serverEntitlement.trialExpiresAt != null
          ? {
              startedAt: serverEntitlement.trialStartedAt,
              expiresAt: serverEntitlement.trialExpiresAt,
            }
          : null
      );
    }
    return getVipAccessStatus(authSession.accountKey, authSession.isVip, vipClockMs);
  }, [authSession, serverEntitlement, vipClockMs]);

  // Vara AI: permanent VIP/admin only. Trial (effectiveVip via trial)
  // and free accounts are locked out in the client and on the server.
  const canUseAi = canUseVaraAi(
    vipStatus,
    authSession?.isBuiltinAdmin,
    authSession?.status === 'admin'
  );

  // Periodically tick clock while a 1-day trial is active so expiry locks features immediately.
  useEffect(() => {
    if (!vipStatus?.trialActive) return;
    const tick = () => setVipClockMs(Date.now());
    const id = window.setInterval(tick, 30_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [vipStatus?.trialActive]);

  const handleOpenUpgrade = useCallback((reason?: string) => {
    setUpgradeModal({ open: true, reason: reason ?? null });
  }, []);

  const handleCloseUpgrade = useCallback(() => {
    setUpgradeModal({ open: false, reason: null });
  }, []);

  const trialStartInFlightRef = useRef(false);
  const handleStartTrial = useCallback(() => {
    if (!accountKey || trialStartInFlightRef.current) return;
    const token = authSession?.token;
    if (!token || token.startsWith('local_') || token.startsWith('offline_')) {
      setUpgradeModal({ open: true, reason: t('app.trialOffline') });
      return;
    }
    trialStartInFlightRef.current = true;
    void (async () => {
      try {
        // Server-side claim: one 1-day trial per account. If this device
        // had an old local-only trial but the server has none, this first
        // claim starts the server trial.
        const res = await fetch(apiUrl('/api/trial/start'), {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await res.json().catch(() => null)) as
          | (Partial<ServerEntitlement> & { errorCode?: string })
          | null;
        if (data && typeof data.effectiveVip === 'boolean') {
          applyEntitlement(accountKey, data as ServerEntitlement);
        }
        if (!res.ok && data?.errorCode !== 'already_vip' && data?.errorCode !== 'trial_already_used') {
          setUpgradeModal({ open: true, reason: t('app.trialFailed') });
        }
      } catch {
        setUpgradeModal({ open: true, reason: t('app.trialOffline') });
      } finally {
        trialStartInFlightRef.current = false;
      }
    })();
  }, [accountKey, authSession?.token, applyEntitlement, t]);

  const aiCircuitRequest = useCallback(async (prompt: string, constraints?: any, context?: any, requestId?: string) => {
    if (!canUseAi) return { ok: false, error: t('menu.aiErrVipOnly') };
    const token = authSession?.token;
    if (!token || token.startsWith('local_') || token.startsWith('offline_')) {
      return { ok: false, error: t('menu.aiLoginRequired') };
    }
    // Server error texts are Persian; map errorCode to the app language so
    // the chatbot never shows the other language by default.
    const aiErrorByCode: Record<string, string> = {
      not_authenticated: t('menu.aiErrAuth'),
      session_expired: t('menu.aiErrSession'),
      bad_prompt: t('menu.aiErrPrompt'),
      bad_constraints: t('menu.aiErrConstraints'),
      bad_context: t('menu.aiErrContext'),
      not_approved: t('menu.aiErrNotApproved'),
      ai_quota: t('menu.aiErrQuota'),
      ai_vip_only: t('menu.aiErrVipOnly'),
      ai_invalid: t('menu.aiErrInvalid'),
      ai_unavailable: t('menu.aiErrProviderBusy'),
      ai_provider_busy: t('menu.aiErrProviderBusy'),
      ai_gate_rejected: t('menu.aiErrGate'),
      ai_server_error: t('menu.aiErrServer'),
      ai_not_circuit: t('menu.aiNotCircuit'),
      ai_ambiguous: t('menu.aiAmbiguous'),
      ai_impossible: t('menu.aiErrImpossible'),
    };
    // Auto-retry transient unavailability (cold start, preview reload
    // killing the fetch, gateway hiccup) with the SAME requestId: quota
    // reserve is idempotent and an exact repeat is served from memory,
    // so a retry can never double-charge or lose a built circuit. This
    // is what made the first tests after an upload flake to
    // "unavailable" while later identical tests passed.
    for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const irMode = context?.irMode === 'off' || context?.irMode === 'legacy' ? context.irMode : 'auto';
      const res = await fetch(apiUrl('/api/ai/circuit'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(58000), body: JSON.stringify({ prompt, constraints, context, lang, requestId, irMode }) });
      const data = await res.json().catch(() => null);
      if ((res.status === 503 || data?.errorCode === 'ai_unavailable' || data?.errorCode === 'ai_provider_busy') && attempt < 2) { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); continue; }
      // Never surface raw gateway/provider English (e.g. upstream timeout):
      // Persian UI only accepts Persian server text, otherwise mapped code.
      const serverError = typeof data?.error === 'string' ? data.error : '';
      const safeServerError = lang === 'fa' ? (/[\u0600-\u06FF]/.test(serverError) ? serverError : '') : (/upstream|timeout|aborted/i.test(serverError) ? '' : serverError);
      const rawDetail = data?.errorCode === 'ai_server_error' && Array.isArray(data?.detail) && data.detail[0] ? ` (${String(data.detail[0]).slice(0, 120)})` : '';
      const diag = !safeServerError && !aiErrorByCode[data?.errorCode] ? ` [HTTP ${res.status}${data?.errorCode ? ' ' + data.errorCode : ''}]` : rawDetail;
      if (!res.ok || (!data?.circuit && !data?.answer && data?.ready !== true)) return { ok: false, error: (safeServerError || aiErrorByCode[data?.errorCode] || t('menu.aiErrServer')) + diag, suggestions: Array.isArray(data?.suggestions)?data.suggestions:[], remaining: data?.quota?.remaining, limit: data?.quota?.limit, unlimited: data?.quota?.unlimited };
      return { ok: true, circuit: data.circuit, ir: data.ir, explanation: data.explanation, scenario: data.scenario, suggestions: data.suggestions, warnings: Array.isArray(data.warnings) ? data.warnings : undefined, ledgerUpdates: Array.isArray(data.ledgerUpdates) ? data.ledgerUpdates : undefined, escalated: Boolean(data.escalated), answer: data.answer, brief: data.brief, ready: data.ready, kind: data.kind, provider: data.provider, requestHash: data.requestHash, remaining: data.quota?.remaining, limit: data.quota?.limit, unlimited: data.quota?.unlimited };
    } catch (e:any) { if (attempt < 2) { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); continue; } const timedOut=/timeout|abort/i.test(String(e?.name??'')+' '+String(e?.message??'')); return { ok: false, error: timedOut ? t('menu.aiErrTimeout') : t('menu.aiErrNetwork') }; }
    }
    return { ok: false, error: t('menu.aiErrServer') };
  }, [authSession?.token, canUseAi, lang, t]);

  const aiFeedbackRequest = useCallback(async (payload: any) => {
    if (!canUseAi) return { ok: false };
    const token = authSession?.token;
    if (!token || token.startsWith('local_') || token.startsWith('offline_')) return { ok: false };
    try {
      const res = await fetch(apiUrl('/api/ai/feedback'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ ...payload, lang }) });
      const data = await res.json().catch(() => null);
      return { ok: res.ok && data?.ok === true, verified: data?.verified === true, suggestions: Array.isArray(data?.suggestions)?data.suggestions:[] };
    } catch { return { ok: false }; }
  }, [authSession?.token, canUseAi, lang]);

  // Pre-export server verification: fresh GET /api/entitlement every time.
  const verifyVipExport = useCallback(async (): Promise<
    'ok' | 'denied' | 'offline'
  > => {
    const token = authSession?.token;
    if (!accountKey || !token || token.startsWith('local_') || token.startsWith('offline_')) {
      return 'offline';
    }
    try {
      const res = await fetch(apiUrl('/api/entitlement'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401 || res.status === 403) return 'denied';
      if (!res.ok) return 'offline';
      const data = (await res.json().catch(() => null)) as
        | Partial<ServerEntitlement>
        | null;
      if (!data || typeof data.effectiveVip !== 'boolean') return 'offline';
      applyEntitlement(accountKey, data as ServerEntitlement);
      return data.effectiveVip ? 'ok' : 'denied';
    } catch {
      return 'offline';
    }
  }, [accountKey, authSession?.token, applyEntitlement]);

  const handleSaveProject = useCallback(
    (projectId: string, snapshot: ProjectSnapshot) => {
      if (!accountKey) return;
      setProjects((prev) =>
        updateSavedProjectSnapshot(accountKey, prev, projectId, snapshot)
      );
    },
    [accountKey]
  );

  const handleCreateProject = useCallback(
    (name: string) => {
      if (!accountKey) return;
      if (!vipStatus?.effectiveVip && projects.length >= FREE_PROJECT_LIMIT) {
        setUpgradeModal({
          open: true,
          reason: t('projects.limitReason', { limit: FREE_PROJECT_LIMIT }),
        });
        return;
      }
      const { project, projects: nextList } = createNewSavedProject(
        accountKey,
        projects,
        name
      );
      setProjects(nextList);
      setActiveProjectId(project.id);
    },
    [accountKey, vipStatus?.effectiveVip, projects, t]
  );

  const handleCreateProjectFromTemplate = useCallback(
    (template: PresetProgram) => {
      if (!accountKey) return;
      const tplCopy = getTemplateCopy(template.id, template.name, template.summary, lang);
      if (!vipStatus?.effectiveVip) {
        setUpgradeModal({
          open: true,
          reason: t('projects.templateLockReasonShort', { name: tplCopy.name }),
        });
        return;
      }
      const { project, projects: nextList } = createNewProjectFromSnapshot(
        accountKey,
        projects,
        tplCopy.name,
        {
          networks: template.networks,
          symbols: template.symbols,
          words: template.words,
        }
      );
      setProjects(nextList);
      setActiveProjectId(project.id);
    },
    [accountKey, vipStatus?.effectiveVip, projects, lang, t]
  );

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      if (!accountKey) return;
      recordTombstone(accountKey, projectId);
      setProjects((prev) => deleteSavedProject(accountKey, prev, projectId));
      setActiveProjectId((prevId) => (prevId === projectId ? null : prevId));
    },
    [accountKey]
  );

  const handleOpenProject = useCallback((projectId: string) => {
    setActiveProjectId(projectId);
  }, []);

  const handleBackToProjects = useCallback(() => {
    setActiveProjectId(null);
  }, []);

  const handleSessionUpdated = useCallback((nextSession: AuthSession) => {
    setAuthSession((prev) => {
      if (!prev) return nextSession;
      if (prev.accountKey !== nextSession.accountKey) {
        migrateAccountStorageKey(prev.accountKey, nextSession.accountKey);
      }
      if (loadAuthSession()) {
        saveAuthSession(nextSession);
      }
      return nextSession;
    });
  }, []);

  const handleLogout = useCallback(() => {
    const token = authSession?.token;
    clearAuthSession();
    setAuthSession(null);
    setServerEntitlement(null);
    setProjects([]);
    setActiveProjectId(null);
    setShowProfile(false);
    setUpgradeModal({ open: false, reason: null });
    if (token && !token.startsWith('local_') && !token.startsWith('offline_')) {
      void fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {
        // Ignore network errors on logout; client state is already cleared.
      });
    }
  }, [authSession?.token]);

  // Phone/browser back, single owner for the whole app: close/minimize the
  // topmost open layer first (utils/backStack), then workspace tab fallback,
  // then projects, and exit only at the projects/login root.
  useBackLayer(upgradeModal.open, () => setUpgradeModal({ open: false, reason: null }), BACK_PRIORITY.upgrade);
  useBackLayer(showProfile, () => setShowProfile(false), BACK_PRIORITY.profile);
  const rootBackRef = useRef({ activeProjectId });
  rootBackRef.current = { activeProjectId };
  useEffect(() => {
    const handleRootBack = (): boolean => {
      if (handleBackPress()) return true;
      if (rootBackRef.current.activeProjectId) {
        setActiveProjectId(null);
        return true;
      }
      return false; // root: native exits, web lets the browser navigate
    };
    let removeNative: (() => void) | undefined;
    if (Capacitor.isNativePlatform()) {
      const listener = CapacitorApp.addListener('backButton', () => {
        if (!handleRootBack()) void CapacitorApp.exitApp();
      });
      removeNative = () => { void listener.then((h) => h.remove()); };
    }
    // Web: browser back minimizes/closes layers instead of leaving the app.
    const onPopState = () => {
      if (handleRootBack()) {
        window.history.pushState(null, '');
      }
    };
    window.history.pushState(null, '');
    window.addEventListener('popstate', onPopState);
    return () => {
      removeNative?.();
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  // Security & live profile/VIP sync: a remembered ("remember me") server session is verified
  // on launch and foreground return. Syncs live `isVip`, `vipRequested`, `username`, `gmail`, etc.
  useEffect(() => {
    const token = authSession?.token;
    const forAccountKey = authSession?.accountKey;
    if (!token || token.startsWith('local_') || token.startsWith('offline_')) {
      setServerEntitlement(null);
      return;
    }
    let cancelled = false;
    // Server entitlement on login/launch and foreground return: trial/VIP
    // display follows the server from here on.
    const fetchEntitlement = async () => {
      try {
        const res = await fetch(apiUrl('/api/entitlement'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (cancelled || !res.ok || !forAccountKey) return;
        const data = (await res.json().catch(() => null)) as
          | Partial<ServerEntitlement>
          | null;
        if (data && typeof data.effectiveVip === 'boolean') {
          applyEntitlement(forAccountKey, data as ServerEntitlement);
        }
      } catch {
        // Offline: keep the local display cache; exports re-verify anyway.
      }
    };
    const validate = async () => {
      try {
        const res = await fetch(apiUrl('/api/auth/me'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (cancelled) return;
        if (res.status === 401) {
          clearAuthSession();
          setAuthSession(null);
          setServerEntitlement(null);
          setProjects([]);
          setActiveProjectId(null);
          setShowProfile(false);
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as {
            username?: string;
            fullName?: string;
            gmail?: string | null;
            isVip?: boolean;
            vipRequested?: boolean;
            vipRequestedAt?: number | null;
            status?: string;
            expiresAt?: number | null;
            isBuiltinAdmin?: boolean;
            trialStartedAt?: number | null;
            trialExpiresAt?: number | null;
            effectiveVip?: boolean;
            profileChangeRequest?: AuthSession['profileChangeRequest'];
          } | null;
          if (data && typeof data.isVip === 'boolean') {
            setAuthSession((prev) => {
              if (!prev) return prev;
              const nextUsername =
                typeof data.username === 'string' && data.username.trim().length > 0
                  ? data.username.trim()
                  : prev.username;
              const nextAccountKey = nextUsername.toLowerCase();
              const nextFullName =
                typeof data.fullName === 'string' ? data.fullName : prev.fullName;
              const nextGmail =
                data.gmail !== undefined ? data.gmail : prev.gmail;
              const nextVipRequested =
                typeof data.vipRequested === 'boolean'
                  ? data.vipRequested
                  : prev.vipRequested;
              const nextVipRequestedAt =
                data.vipRequestedAt !== undefined
                  ? data.vipRequestedAt
                  : prev.vipRequestedAt;
              const nextStatus =
                typeof data.status === 'string' ? data.status : undefined;
              const nextExpiresAt =
                data.expiresAt !== undefined ? data.expiresAt : prev.expiresAt;
              const nextBuiltin =
                typeof data.isBuiltinAdmin === 'boolean'
                  ? data.isBuiltinAdmin
                  : false;
              const nextProfileChangeRequest =
                data.profileChangeRequest !== undefined
                  ? data.profileChangeRequest
                  : prev.profileChangeRequest;
              const nextTrialStartedAt =
                data.trialStartedAt !== undefined
                  ? data.trialStartedAt
                  : prev.trialStartedAt;
              const nextTrialExpiresAt =
                data.trialExpiresAt !== undefined
                  ? data.trialExpiresAt
                  : prev.trialExpiresAt;
              const nextEffectiveVip =
                typeof data.effectiveVip === 'boolean'
                  ? data.effectiveVip
                  : prev.effectiveVip;

              if (
                prev.username === nextUsername &&
                prev.accountKey === nextAccountKey &&
                prev.isVip === data.isVip &&
                prev.fullName === nextFullName &&
                prev.gmail === nextGmail &&
                prev.vipRequested === nextVipRequested &&
                prev.vipRequestedAt === nextVipRequestedAt &&
                prev.status === nextStatus &&
                prev.expiresAt === nextExpiresAt &&
                prev.isBuiltinAdmin === nextBuiltin &&
                prev.trialStartedAt === nextTrialStartedAt &&
                prev.trialExpiresAt === nextTrialExpiresAt &&
                prev.effectiveVip === nextEffectiveVip &&
                JSON.stringify(prev.profileChangeRequest ?? null) ===
                  JSON.stringify(nextProfileChangeRequest ?? null)
              ) {
                return prev;
              }

              if (prev.accountKey !== nextAccountKey) {
                migrateAccountStorageKey(prev.accountKey, nextAccountKey);
              }

              const updated: AuthSession = {
                ...prev,
                username: nextUsername,
                accountKey: nextAccountKey,
                isVip: data.isVip!,
                fullName: nextFullName,
                gmail: nextGmail,
                vipRequested: nextVipRequested,
                vipRequestedAt: nextVipRequestedAt,
                status: nextStatus,
                expiresAt: nextExpiresAt,
                isBuiltinAdmin: nextBuiltin,
                trialStartedAt: nextTrialStartedAt,
                trialExpiresAt: nextTrialExpiresAt,
                effectiveVip: nextEffectiveVip,
                profileChangeRequest: nextProfileChangeRequest,
              };
              if (loadAuthSession()) {
                saveAuthSession(updated);
              }
              return updated;
            });
          }
        }
      } catch {
        // Server unreachable: keep the remembered session for offline use.
      }
    };
    void validate();
    void fetchEntitlement();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void validate();
        void fetchEntitlement();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [authSession?.token, authSession?.accountKey, applyEntitlement]);

  if (showSplash) {
    return <SplashScreen onComplete={() => setShowSplash(false)} />;
  }

  if (!hasChosenLanguage) {
    return <LanguageSelectScreen />;
  }

  if (showPermissions) {
    return <PermissionsGate onComplete={() => setShowPermissions(false)} />;
  }

  if (!authSession || !vipStatus) {
    return (
      <>
      <LoginScreen
        onLoginSuccess={(rawSession, rememberMe = true) => {
          // Security fix 1: local/offline sessions never carry VIP/admin privileges;
          // server sessions get privileges only from the server response + /api/auth/me.
          const session: AuthSession =
            rawSession.token.startsWith('local_') || rawSession.token.startsWith('offline_')
              ? { ...rawSession, isVip: false, isBuiltinAdmin: false, status: undefined }
              : rawSession;
          if (rememberMe) {
            saveAuthSession(session);
          } else {
            clearAuthSession();
          }
          if (
            session.trialStartedAt !== undefined ||
            session.trialExpiresAt !== undefined
          ) {
            cacheServerTrial(
              session.accountKey,
              session.trialStartedAt != null && session.trialExpiresAt != null
                ? {
                    startedAt: session.trialStartedAt,
                    expiresAt: session.trialExpiresAt,
                  }
                : null
            );
          }
          const accountProjects = loadSavedProjects(session.accountKey);
          setActiveProjectId(null);
          setShowProfile(false);
          setProjects(accountProjects);
          setVipClockMs(Date.now());
          setUpgradeModal({ open: false, reason: null });
          setAuthSession(session);
        }}
      />
      <AndroidUpdateBanner />
      </>
    );
  }

  const activeProject = activeProjectId
    ? projects.find((p) => p.id === activeProjectId) ?? null
    : null;

  return (
    <>
      {!activeProject ? (
        <Suspense fallback={<ScreenFallback />}>
        <ProjectsScreen
          key={authSession.accountKey}
          username={authSession.username}
          fullName={authSession.fullName}
          isAdmin={Boolean(authSession.isBuiltinAdmin) || authSession.status === 'admin'}
          projects={projects}
          vipStatus={vipStatus}
          onCreateProject={handleCreateProject}
          onCreateFromTemplate={handleCreateProjectFromTemplate}
          onOpenProject={handleOpenProject}
          onDeleteProject={handleDeleteProject}
          onOpenUpgrade={handleOpenUpgrade}
          onOpenProfile={() => setShowProfile(true)}
        />
        </Suspense>
      ) : (
        <SimaticWorkspace
          key={activeProject.id}
          project={activeProject}
          onSaveProject={handleSaveProject}
          onBackToProjects={handleBackToProjects}
          username={authSession.username}
          isBuiltinAdmin={authSession.isBuiltinAdmin}
          isVip={vipStatus.effectiveVip}
          canUseAi={canUseAi}
          vipStatus={vipStatus}
          onOpenUpgrade={handleOpenUpgrade}
          onStartTrial={handleStartTrial}
          onVerifyVipExport={verifyVipExport}
          onAiCircuitRequest={aiCircuitRequest}
        onAiFeedbackRequest={aiFeedbackRequest}
          onCreateProjectFromTemplate={handleCreateProjectFromTemplate}
          onOpenProfile={() => setShowProfile(true)}
          appTheme={appTheme}
          onChangeAppTheme={setAppTheme}
        />
      )}

      {showProfile && (
        <div className="fixed inset-0 z-40 bg-[#131922]">
          <Suspense fallback={<ScreenFallback />}>
          <ProfileScreen
            session={authSession}
            vipStatus={vipStatus}
            onBack={() => setShowProfile(false)}
            onLogout={handleLogout}
            onStartTrial={handleStartTrial}
            onOpenUpgrade={handleOpenUpgrade}
            onSessionUpdated={handleSessionUpdated}
            appTheme={appTheme}
            onChangeAppTheme={setAppTheme}
          />
          </Suspense>
        </div>
      )}

      {upgradeModal.open && (
        <Suspense fallback={null}>
        <UpgradeModal
          username={authSession.username}
          vipStatus={vipStatus}
          reason={upgradeModal.reason}
          onStartTrial={handleStartTrial}
          onClose={handleCloseUpgrade}
        />
        </Suspense>
      )}
      <AndroidUpdateBanner />
    </>
  );
}
