import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BottomTab,
  BoxPinKey,
  ElementNode,
  ElementType,
  EvaluationResult,
  InputSwitchMode,
  Network,
  PlcMemory,
  PresetProgram,
  ProjectSnapshot,
  SavedProjectRecord,
  SchematicTheme,
  SelectionTarget,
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
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { PRESET_PROGRAMS } from './data/presets';
import { TopBar } from './components/TopBar';
import { LadderView, SelectOpenPanel } from './components/LadderView';
import { InstructionToolbar, ToolbarAction } from './components/InstructionToolbar';
import { BranchClosePicker } from './components/BranchClosePicker';
import { IORack } from './components/IORack';
import { EditDrawer } from './components/EditDrawer';
import { MenuDrawer, MenuSection } from './components/MenuDrawer';
import { BottomNav } from './components/BottomNav';
import { AuthSession, LoginScreen } from './components/LoginScreen';
import { SplashScreen } from './components/SplashScreen';
import { PermissionsGate, permissionsAccepted } from './components/PermissionsGate';
import { Capacitor } from '@capacitor/core';
import { ProjectsScreen } from './components/ProjectsScreen';
import { apiUrl } from './config';
import {
  clearAuthSession,
  createNewSavedProject,
  deleteSavedProject,
  loadAuthSession,
  loadSavedProjects,
  saveAuthSession,
  updateSavedProjectSnapshot,
} from './engine/projectStorage';

const MAX_HISTORY = 50;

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
  isVip: boolean;
  onLogout: () => void;
}

function SimaticWorkspace({
  project,
  onSaveProject,
  onBackToProjects,
  username,
  isVip,
  onLogout,
}: SimaticWorkspaceProps) {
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

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [scanIntervalMs, setScanIntervalMs] = useState<number>(50);
  const [activeTab, setActiveTab] = useState<BottomTab>('io');
  const [menuSection, setMenuSection] = useState<MenuSection>('stl');
  const [switchMode, setSwitchMode] = useState<InputSwitchMode>('latch');
  const [isIOMinimized, setIsIOMinimized] = useState<boolean>(false);
  const [isInstructionsMinimized, setIsInstructionsMinimized] = useState<boolean>(false);
  const [isEditMinimized, setIsEditMinimized] = useState<boolean>(false);
  const [isMenuMinimized, setIsMenuMinimized] = useState<boolean>(false);
  const [theme, setTheme] = useState<SchematicTheme>('dark');
  const [toast, setToast] = useState<string | null>(null);
  const [showRunBlockedBanner, setShowRunBlockedBanner] = useState<boolean>(false);
  const [pendingDeleteNetworkId, setPendingDeleteNetworkId] = useState<string | null>(null);

  const customIO = history.present.customIO ?? [];
  const programBitAddresses = useMemo(
    () => extractProgramBitAddresses(networks),
    [networks]
  );
  const validationSummary = useMemo(
    () => validateProgramRules(networks),
    [networks]
  );

  // First hard Siemens-rule error (severity 'error'); warnings/info never block RUN.
  const firstRuleError = useMemo(
    () => validationSummary.violations.find((v) => v.severity === 'error') ?? null,
    [validationSummary]
  );
  const runBlockedMessage = firstRuleError
    ? `Cannot run: NW${firstRuleError.networkIndex + 1} — Rule ${firstRuleError.ruleCode.replace(/^R/, '')}: ${firstRuleError.message}`
    : null;

  const [selection, setSelection] = useState<SelectionTarget>(() => ({
    networkId: history.present.networks[0]?.id ?? '',
    nodeId: null,
  }));

  const memoryRef = useRef<PlcMemory>(createInitialMemory(history.present.words));
  const networksRef = useRef<Network[]>(networks);
  const isRunningRef = useRef<boolean>(isRunning);

  networksRef.current = networks;
  isRunningRef.current = isRunning;

  const [evaluation, setEvaluation] = useState<EvaluationResult>(() =>
    evaluateProgram(networks, memoryRef.current, 0, false)
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist active project snapshot to saved projects in localStorage on edits
  const didMountProjectRef = useRef(false);
  useEffect(() => {
    if (!didMountProjectRef.current) {
      didMountProjectRef.current = true;
      return;
    }
    onSaveProject(project.id, history.present);
  }, [project.id, history.present, onSaveProject]);

  // Run an immediate single PLC scan step
  const runScanStep = useCallback((dtMs: number) => {
    const res = evaluateProgram(
      networksRef.current,
      memoryRef.current,
      dtMs,
      isRunningRef.current
    );
    memoryRef.current = res.memory;
    setEvaluation(res);
  }, []);

  // Siemens-rule hard errors block execution: if an edit introduces one
  // while running, auto-stop and de-energise outputs (STOP evaluation
  // clears Q outputs) instead of running invalid logic. Declared before
  // the scan/re-evaluate effects so isRunningRef is already false when
  // they run in the same commit.
  useEffect(() => {
    if (isRunning && firstRuleError) {
      isRunningRef.current = false;
      setIsRunning(false);
      setShowRunBlockedBanner(true);
      showToast('PLC stopped: Siemens rule error');
      runScanStep(0);
    }
    if (!firstRuleError) {
      setShowRunBlockedBanner(false);
    }
  }, [isRunning, firstRuleError, runScanStep, showToast]);

  // Periodic OB1 scan cycle loop
  useEffect(() => {
    let lastTs = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(250, Math.max(10, now - lastTs));
      lastTs = now;
      if (isRunningRef.current) {
        runScanStep(dt);
      }
    }, scanIntervalMs);
    return () => window.clearInterval(timer);
  }, [scanIntervalMs, runScanStep]);

  // Re-evaluate immediately when RUN/STOP or networks change
  useEffect(() => {
    runScanStep(0);
  }, [isRunning, networks, runScanStep]);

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

  const handleToggleRun = useCallback(() => {
    if (!isRunning && firstRuleError) {
      // Refuse RUN while a hard Siemens-rule error exists: stay STOPPED,
      // outputs de-energised, banner names the network and rule.
      isRunningRef.current = false;
      setIsRunning(false);
      setShowRunBlockedBanner(true);
      runScanStep(0);
      return;
    }
    const next = !isRunning;
    isRunningRef.current = next;
    setIsRunning(next);
    if (next) setShowRunBlockedBanner(false);
    showToast(next ? 'PLC switched to RUN' : 'PLC switched to STOP');
  }, [isRunning, firstRuleError, runScanStep, showToast]);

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
    showToast('Added new network');
  }, [commitProject, showToast]);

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

  const handleOpenSiemensRules = useCallback((networkId: string) => {
    setSelection({ networkId, nodeId: null });
    setMenuSection('rules');
    setActiveTab('menu');
    setIsMenuMinimized(false);
  }, []);

  const handleToolbarAction = useCallback(
    (action: ToolbarAction) => {
      if (!selectedNetwork) return;

      const pinTargetOwner = activeSelection.pinOwnerId ?? pinParentContext?.owner.id;
      const pinTargetName = activeSelection.pinName ?? pinParentContext?.pin;

      if (action.kind === 'F8_BRANCH') {
        const guard = checkF8BranchAllowed(networks, activeSelection);
        if (!guard.allowed) {
          showToast(guard.reason || 'F8 branch blocked by Siemens LAD rules.');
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
              ? `Open branch created in ${pinTargetName} pin — choose closing point & instruction`
              : 'Open branch created — choose where to close it & tap an instruction'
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
            ? 'F9 branch extended right'
            : 'Select a contact inside a branch with a neighbor on the right'
        );
        return;
      }

      const guard = checkElementInsertAllowed(networks, activeSelection, action.type);
      if (!guard.allowed) {
        showToast(guard.reason || 'Placement blocked by Siemens LAD rules.');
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
    [selectedNetwork, activeSelection, pinParentContext, commitProject, showToast, networks]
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
        showToast('Empty parallel branch added — tap an instruction');
      }
    },
    [activeSelection.pinOwnerId, activeSelection.pinName, pinParentContext, commitProject, showToast]
  );

  const handleCloseBranchAt = useCallback(
    (branchId: string, splitCount: number) => {
      let chosenLabel = 'chosen point';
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
        if (updatedInfo) chosenLabel = updatedInfo.currentLabel;
        return { ...prev, networks: nextNets };
      });
      showToast(`Branch closed ${chosenLabel}`);
    },
    [activeSelection.networkId, commitProject, showToast]
  );

  const handleUncloseBranch = useCallback(
    (branchId: string) => {
      commitProject((prev) => ({
        ...prev,
        networks: uncloseBranch(prev.networks, activeSelection.networkId, branchId),
      }));
      showToast('Branch unclosed (open)');
    },
    [activeSelection.networkId, commitProject, showToast]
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
      showToast(`Cleared ${pin} pin row`);
    },
    [activeSelection.networkId, commitProject, showToast]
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
          showToast(guard.reason || 'Update blocked by Siemens LAD rules.');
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
    [activeSelection, networks, showToast, commitProject]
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
    showToast('Element deleted');
  }, [activeSelection, pinParentContext, commitProject, showToast]);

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
    showToast('Empty branch deleted');
  }, [selectedEmptyBranch, activeSelection.networkId, commitProject, showToast]);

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
      showToast('Branch deleted');
    },
    [networks, activeSelection.networkId, commitProject, showToast]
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
      showToast('Element deleted');
    },
    [activeSelection.networkId, commitProject, showToast]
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
    showToast('Network rung cleared');
  }, [activeSelection.networkId, commitProject, showToast]);

  const handleRequestDeleteNetwork = useCallback(
    (networkId: string) => {
      if (networks.length <= 1) {
        showToast('At least one network is required');
        return;
      }
      setPendingDeleteNetworkId(networkId);
    },
    [networks.length, showToast]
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
    showToast('Network deleted and renumbered');
  }, [pendingDeleteNetworkId, networks, activeSelection.networkId, commitProject, showToast]);

  const pendingDeleteNetworkInfo = useMemo(() => {
    if (!pendingDeleteNetworkId) return null;
    const idx = networks.findIndex((n) => n.id === pendingDeleteNetworkId);
    if (idx === -1) return null;
    const net = networks[idx];
    return {
      id: net.id,
      index: idx,
      title: net.title || `Network ${idx + 1}`,
    };
  }, [pendingDeleteNetworkId, networks]);

  // I/O Rack direct handlers (update memory immediately & re-scan synchronously)
  const handleSetInput = useCallback(
    (addr: string, value: boolean) => {
      const next = cloneMemory(memoryRef.current);
      next.inputs[addr] = value;
      memoryRef.current = next;
      runScanStep(0);
    },
    [runScanStep]
  );

  const handleToggleInput = useCallback(
    (addr: string) => {
      const next = cloneMemory(memoryRef.current);
      next.inputs[addr] = !next.inputs[addr];
      memoryRef.current = next;
      runScanStep(0);
    },
    [runScanStep]
  );

  const handleToggleMarker = useCallback(
    (addr: string) => {
      const next = cloneMemory(memoryRef.current);
      next.markers[addr] = !next.markers[addr];
      memoryRef.current = next;
      runScanStep(0);
    },
    [runScanStep]
  );

  const handleSetWord = useCallback(
    (wordAddr: string, value: number) => {
      const next = cloneMemory(memoryRef.current);
      next.words[wordAddr] = value;
      memoryRef.current = next;
      runScanStep(0);
    },
    [runScanStep]
  );

  const handleSetAI0 = useCallback(
    (value: number) => {
      const next = cloneMemory(memoryRef.current);
      next.ai0 = value;
      memoryRef.current = next;
      runScanStep(0);
    },
    [runScanStep]
  );

  const handleResetIO = useCallback(() => {
    memoryRef.current = createInitialMemory();
    runScanStep(0);
    showToast('I/O, memory, words, timers & counters reset');
  }, [runScanStep, showToast]);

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
      showToast(`Added ${addr} to I/O rack`);
    },
    [commitProject, showToast]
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
      showToast(`Removed ${addr}`);
    },
    [commitProject, showToast]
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
      showToast(`Loaded: ${preset.name}`);
    },
    [commitProject, showToast]
  );

  const handleExportJSON = useCallback(() => {
    if (!isVip) return;
    const payload: ProjectSnapshot = {
      ...history.present,
      words: { ...memoryRef.current.words },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'simatic-lad-project.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Project exported as simatic-lad-project.json');
  }, [isVip, history.present, showToast]);

  const handleImportJSON = useCallback(
    (jsonText: string) => {
      if (!isVip) return;
      const raw = JSON.parse(jsonText);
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
      showToast('Project imported');
    },
    [isVip, commitProject, showToast]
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
        return `NW${selectedNetworkIndex + 1} · ${selectedEmptyBranch.pinOwner.type} ${selectedEmptyBranch.pinOwner.address} (${getBoxPinLabel(selectedEmptyBranch.pinOwner.type, selectedEmptyBranch.pinName)}) → Empty Branch`;
      }
      return `NW${selectedNetworkIndex + 1} → Empty Branch`;
    }
    if (activeSelection.isBranchEnd && activeBranchClosingInfo) {
      return `NW${selectedNetworkIndex + 1} · Branch (${activeBranchClosingInfo.isClosed ? `closes ${activeBranchClosingInfo.currentLabel}` : 'open'})`;
    }
    if (selectedElement && activeBoxPin) {
      return `NW${selectedNetworkIndex + 1} · ${selectedElement.type} ${selectedElement.address} → ${getBoxPinLabel(selectedElement.type, activeBoxPin)} Pin`;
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
  ]);

  return (
    <div className="w-full max-w-full h-[100dvh] overflow-hidden flex flex-col bg-[#1F2328] text-[#E8EAED]">
      {/* Top Bar: Back to Projects + Project Title + 4 controls (RUN, New Network, Undo, Redo) */}
      <TopBar
        isRunning={isRunning}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        projectName={project.name}
        onToggleRun={handleToggleRun}
        onNewNetwork={handleNewNetwork}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onBackToProjects={onBackToProjects}
      />

      {/* Siemens-rule RUN block banner: stays until the error is fixed or dismissed */}
      {showRunBlockedBanner && runBlockedMessage && (
        <div
          role="alert"
          className="shrink-0 mx-2.5 sm:mx-4 mt-2 px-3 py-2 rounded-lg bg-[#2A2E33] border border-[#EF4444] text-xs font-medium text-[#E8EAED] flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444] mt-px" />
          <span className="flex-1 leading-snug">{runBlockedMessage}</span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setShowRunBlockedBanner(false)}
            className="shrink-0 min-w-[28px] min-h-[28px] -my-1 -mr-1 rounded-md flex items-center justify-center text-[#9AA0A6] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Full-width Ladder Workspace (isolated horizontal scroll inside networks, zero page overflow) */}
      <LadderView
        networks={networks}
        symbols={symbols}
        evaluation={evaluation}
        validationSummary={validationSummary}
        isRunning={isRunning}
        selection={activeSelection}
        theme={theme}
        onSelect={handleSelect}
        onAddParallelLeg={handleAddParallelLeg}
        onRequestDeleteNetwork={handleRequestDeleteNetwork}
        onOpenSiemensRules={handleOpenSiemensRules}
        onNewNetwork={handleNewNetwork}
      />

      {/* Transient non-blocking feedback banner */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-[82px] left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-24px)] px-3.5 py-1.5 rounded-lg bg-[#2A2E33]/95 border border-[#4A5058] text-xs font-medium text-[#E8EAED] shadow-lg text-center leading-snug"
        >
          {toast}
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
            deleteLabel="Delete Branch"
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
          deleteLabel="Delete Branch"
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
          isRunning={isRunning}
          switchMode={switchMode}
          isMinimized={isIOMinimized}
          onToggleMinimize={() => setIsIOMinimized((prev) => !prev)}
          onChangeSwitchMode={setSwitchMode}
          onSetInput={handleSetInput}
          onToggleInput={handleToggleInput}
          onToggleMarker={handleToggleMarker}
          onSetWord={handleSetWord}
          onSetAI0={handleSetAI0}
          onAddCustomIO={handleAddCustomIO}
          onRemoveCustomIO={handleRemoveCustomIO}
        />
      )}

      {activeTab === 'edit' && (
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
      )}

      {activeTab === 'menu' && (
        <MenuDrawer
          networks={networks}
          symbols={symbols}
          validationSummary={validationSummary}
          scanIntervalMs={scanIntervalMs}
          theme={theme}
          section={menuSection}
          onChangeSection={setMenuSection}
          onSelectNetwork={(netId) => setSelection({ networkId: netId, nodeId: null })}
          onChangeScanInterval={setScanIntervalMs}
          onChangeTheme={setTheme}
          onLoadPreset={handleLoadPreset}
          onUpdateSymbol={handleUpdateSymbol}
          onResetIO={handleResetIO}
          onExportJSON={handleExportJSON}
          onImportJSON={handleImportJSON}
          username={username}
          isVip={isVip}
          onLogout={onLogout}
          onBackToProjects={onBackToProjects}
          isMinimized={isMenuMinimized}
          onToggleMinimize={() => setIsMenuMinimized((prev) => !prev)}
        />
      )}

      {/* Bottom Navigation Bar: 4 Tabs (Instructions, I/O, Edit, Menu) */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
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
            className="w-full max-w-sm rounded-xl bg-[#2A2E33] border border-[#3A3F45] shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#3A3F45] border border-[#4A5058] text-[#E8EAED] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3
                  id="delete-network-dialog-title"
                  className="text-sm font-bold text-white"
                >
                  Delete Network NW{pendingDeleteNetworkInfo.index + 1}?
                </h3>
                <p className="text-xs font-mono text-[#E8EAED] mt-0.5 break-words">
                  NW {pendingDeleteNetworkInfo.index + 1} · {pendingDeleteNetworkInfo.title}
                </p>
              </div>
            </div>

            <p className="text-xs text-[#9AA0A6] leading-relaxed">
              This removes the entire network and renumbers the remaining networks in order. You can still Undo if needed.
            </p>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteNetworkId(null)}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteNetwork}
                className="delete-button flex-1 min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Delete Network</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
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

  const accountKey = authSession?.accountKey ?? null;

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
      const { project, projects: nextList } = createNewSavedProject(
        accountKey,
        projects,
        name
      );
      setProjects(nextList);
      setActiveProjectId(project.id);
    },
    [accountKey, projects]
  );

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      if (!accountKey) return;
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

  const handleLogout = useCallback(() => {
    const token = authSession?.token;
    clearAuthSession();
    setAuthSession(null);
    setProjects([]);
    setActiveProjectId(null);
    if (token && !token.startsWith('local_')) {
      void fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {
        // Ignore network errors on logout; client state is already cleared.
      });
    }
  }, [authSession?.token]);

  // Security: a remembered ("remember me") server session is not trusted
  // blindly. On launch — and whenever the app comes back to the front —
  // the server is asked whether the account still exists and is approved.
  // If the account was deleted, suspended or expired, the server answers
  // 401 and the app logs out at once instead of staying inside.
  // A network failure is ignored (offline use keeps working); only an
  // explicit 401 ends the session. Local/offline sessions (local_*) are
  // not server sessions and are left alone.
  useEffect(() => {
    const token = authSession?.token;
    if (!token || token.startsWith('local_')) return;
    let cancelled = false;
    const validate = async () => {
      try {
        const res = await fetch(apiUrl('/api/auth/me'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!cancelled && res.status === 401) {
          clearAuthSession();
          setAuthSession(null);
          setProjects([]);
          setActiveProjectId(null);
        }
      } catch {
        // Server unreachable: keep the remembered session for offline use.
      }
    };
    void validate();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void validate();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [authSession?.token]);

  if (showSplash) {
    return <SplashScreen onComplete={() => setShowSplash(false)} />;
  }

  if (showPermissions) {
    return <PermissionsGate onComplete={() => setShowPermissions(false)} />;
  }

  if (!authSession) {
    return (
      <LoginScreen
        onLoginSuccess={(session, rememberMe = true) => {
          if (rememberMe) {
            saveAuthSession(session);
          } else {
            clearAuthSession();
          }
          const accountProjects = loadSavedProjects(session.accountKey);
          setActiveProjectId(null);
          setProjects(accountProjects);
          setAuthSession(session);
        }}
      />
    );
  }

  const activeProject = activeProjectId
    ? projects.find((p) => p.id === activeProjectId) ?? null
    : null;

  if (!activeProject) {
    return (
      <ProjectsScreen
        key={authSession.accountKey}
        username={authSession.username}
        projects={projects}
        onCreateProject={handleCreateProject}
        onOpenProject={handleOpenProject}
        onDeleteProject={handleDeleteProject}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <SimaticWorkspace
      key={`${authSession.accountKey}:${activeProject.id}`}
      project={activeProject}
      onSaveProject={handleSaveProject}
      onBackToProjects={handleBackToProjects}
      username={authSession.username}
      isVip={authSession.isVip}
      onLogout={handleLogout}
    />
  );
}

