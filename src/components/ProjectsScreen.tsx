import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronRight,
  Cpu,
  Crown,
  FolderKanban,
  Layers,
  Lock,
  LogOut,
  Plus,
  Trash2,
  User,
} from 'lucide-react';
import { PresetProgram, SavedProjectRecord, VipAccessStatus } from '../types/plc';
import { FREE_PROJECT_LIMIT } from '../engine/projectStorage';
import { INDUSTRIAL_TEMPLATES } from '../data/templates';

interface ProjectsScreenProps {
  username: string;
  projects: SavedProjectRecord[];
  vipStatus: VipAccessStatus;
  onCreateProject: (name: string) => void;
  onCreateFromTemplate: (template: PresetProgram) => void;
  onOpenProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenUpgrade: (reason?: string) => void;
  onLogout: () => void;
}

function formatUpdatedTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Saved locally';
  }
}

export const ProjectsScreen: React.FC<ProjectsScreenProps> = ({
  username,
  projects,
  vipStatus,
  onCreateProject,
  onCreateFromTemplate,
  onOpenProject,
  onDeleteProject,
  onOpenUpgrade,
  onLogout,
}) => {
  const [showNewDialog, setShowNewDialog] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectError, setNewProjectError] = useState<string | null>(null);
  const [pendingDeleteProject, setPendingDeleteProject] =
    useState<SavedProjectRecord | null>(null);

  const hasVipAccess = vipStatus.effectiveVip;
  const atFreeLimit = !hasVipAccess && projects.length >= FREE_PROJECT_LIMIT;

  const openCreateDialog = () => {
    if (atFreeLimit) {
      onOpenUpgrade(
        `Free accounts can save up to ${FREE_PROJECT_LIMIT} projects (${projects.length}/${FREE_PROJECT_LIMIT} used). Upgrade to VIP or start your 7-day trial for unlimited projects.`
      );
      return;
    }
    setNewProjectName('');
    setNewProjectError(null);
    setShowNewDialog(true);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasVipAccess && projects.length >= FREE_PROJECT_LIMIT) {
      setShowNewDialog(false);
      onOpenUpgrade(
        `Free accounts can save up to ${FREE_PROJECT_LIMIT} projects. Upgrade to VIP for unlimited projects.`
      );
      return;
    }
    const trimmed = newProjectName.trim();
    if (!trimmed) {
      setNewProjectError('Please enter a project name.');
      return;
    }
    setShowNewDialog(false);
    setNewProjectName('');
    setNewProjectError(null);
    onCreateProject(trimmed);
  };

  const handleConfirmDelete = () => {
    if (!pendingDeleteProject) return;
    const id = pendingDeleteProject.id;
    setPendingDeleteProject(null);
    onDeleteProject(id);
  };

  const handleTemplateTap = (template: PresetProgram) => {
    if (!hasVipAccess) {
      onOpenUpgrade(
        `"${template.name}" is a VIP industrial template. Upgrade to VIP or start your 7-day free trial to open templates.`
      );
      return;
    }
    onCreateFromTemplate(template);
  };

  return (
    <div className="h-full w-full max-w-full overflow-hidden flex flex-col bg-[#1F2328] text-[#E8EAED]">
      {/* Top Header */}
      <header className="pt-safe w-full shrink-0 bg-[#23272C] border-b border-[#3A3F45]">
        <div className="w-full max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#2A2E33] border border-[#3A3F45] flex items-center justify-center text-[#E8EAED] shrink-0">
              <Cpu className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
                SIMATIC LAD Studio Mobile
              </h1>
              <div className="flex items-center gap-1.5 text-xs text-[#9AA0A6] truncate">
                <User className="w-3 h-3 text-[#E8EAED] shrink-0" />
                <span className="truncate">
                  Operator <span className="font-mono font-semibold text-[#E8EAED]">{username}</span>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#2A2E33] border border-[#3A3F45] font-mono text-[10px] font-bold text-[#E8EAED] shrink-0">
                  {vipStatus.source === 'permanent'
                    ? 'VIP'
                    : vipStatus.trialActive
                      ? `TRIAL · ${vipStatus.remainingDays}d`
                      : 'FREE'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenUpgrade()}
              className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Crown className="w-4 h-4 text-[#E8EAED] shrink-0" />
              <span>
                {vipStatus.source === 'permanent'
                  ? 'VIP Active'
                  : vipStatus.trialActive
                    ? `Trial (${vipStatus.remainingDays}d)`
                    : 'Upgrade to VIP'}
              </span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4 text-[#E8EAED] shrink-0" />
              <span>Log out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Projects Workspace */}
      <main className="flex-1 min-h-0 w-full overflow-y-auto overscroll-y-contain tia-scroll pb-safe">
        <div className="w-full max-w-4xl mx-auto px-4 pt-6 pb-12 space-y-6">
          {/* Primary Action + Section Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[#9AA0A6]">
                <FolderKanban className="w-4 h-4 text-[#E8EAED] shrink-0" />
                <span className="text-xs font-semibold tracking-wide uppercase">Projects</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                PLC Workspace Projects
              </h2>
              <p className="text-xs sm:text-sm text-[#9AA0A6]">
                Create a new empty project or open a saved SIMATIC S7 ladder program in the editor.
              </p>
            </div>

            <button
              type="button"
              onClick={openCreateDialog}
              className="min-h-[46px] px-5 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#4A5058] text-sm font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.98] shrink-0 whitespace-nowrap cursor-pointer shadow-sm"
            >
              {atFreeLimit ? (
                <Lock className="w-4 h-4 shrink-0" />
              ) : (
                <Plus className="w-4 h-4 shrink-0" />
              )}
              <span>New Project</span>
            </button>
          </div>

          {/* Saved Projects List */}
          <section aria-labelledby="saved-projects-heading" className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#3A3F45] pb-2">
              <h3 id="saved-projects-heading" className="text-xs font-semibold text-[#E8EAED]">
                Saved Projects
              </h3>
              <span className="text-xs font-mono tabular-nums text-[#9AA0A6]">
                {hasVipAccess
                  ? `${projects.length} ${projects.length === 1 ? 'project' : 'projects'} · Unlimited`
                  : `${projects.length} / ${FREE_PROJECT_LIMIT} free projects`}
              </span>
            </div>

            {projects.length === 0 ? (
              <div className="rounded-xl bg-[#2A2E33] border border-dashed border-[#4A5058] p-6 text-center space-y-3">
                <p className="text-sm text-white font-medium">
                  No saved projects yet.
                </p>
                <p className="text-xs text-[#9AA0A6]">
                  Tap New Project to name and start a blank SIMATIC S7 ladder project.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {projects.map((proj) => {
                  const nwCount = proj.snapshot.networks.length;
                  const subtitleText =
                    nwCount === 0
                      ? 'Empty project · 0 networks'
                      : `NW1: ${proj.snapshot.networks[0]?.title || 'Network 1'}`;

                  return (
                    <div
                      key={proj.id}
                      className="w-full min-h-[76px] p-3.5 rounded-xl bg-[#2A2E33] border border-[#3A3F45] hover:border-[#5A6068] flex items-center justify-between gap-2.5 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="flex-1 min-w-0 min-h-[48px] text-left flex items-center justify-between gap-2 cursor-pointer group focus:outline-none"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm font-bold text-white group-hover:text-[#E8EAED] truncate">
                            {proj.name}
                          </div>
                          <div className="text-xs text-[#E8EAED] truncate">
                            {subtitleText}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#9AA0A6]">
                            <span>
                              {nwCount} {nwCount === 1 ? 'network' : 'networks'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatUpdatedTime(proj.updatedAt)}</span>
                          </div>
                        </div>
                        <ChevronRight className="w-5 h-5 text-[#9AA0A6] group-hover:text-white shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setPendingDeleteProject(proj)}
                        aria-label={`Delete project ${proj.name}`}
                        title={`Delete ${proj.name}`}
                        className="delete-button min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Delete</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Industrial Templates Library (VIP) */}
          <section aria-labelledby="templates-library-heading" className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#3A3F45] pb-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#E8EAED] shrink-0" />
                <h3 id="templates-library-heading" className="text-xs font-semibold text-[#E8EAED]">
                  Industrial Templates Library
                </h3>
              </div>
              <span className="px-2 py-0.5 rounded bg-[#2A2E33] border border-[#3A3F45] text-[10px] font-mono font-bold text-[#E8EAED] flex items-center gap-1">
                {!hasVipAccess && <Lock className="w-3 h-3" />}
                <span>{hasVipAccess ? 'VIP UNLOCKED' : 'VIP LOCKED'}</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {INDUSTRIAL_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleTemplateTap(tpl)}
                  className="w-full min-h-[76px] p-3.5 rounded-xl bg-[#2A2E33] hover:bg-[#3A3F45]/70 border border-[#3A3F45] text-left flex items-start justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-bold text-white flex items-center gap-1.5">
                      {!hasVipAccess && <Lock className="w-3.5 h-3.5 text-[#9AA0A6] shrink-0" />}
                      <span className="truncate">{tpl.name}</span>
                    </div>
                    <p className="text-xs text-[#9AA0A6] leading-snug">
                      {tpl.summary}
                    </p>
                    <div className="text-[11px] font-mono text-[#E8EAED]">
                      {tpl.networks.length} {tpl.networks.length === 1 ? 'network' : 'networks'}
                    </div>
                  </div>
                  <span className="px-2 py-1 rounded-md bg-[#3A3F45] border border-[#4A5058] text-[11px] font-semibold text-[#E8EAED] shrink-0 flex items-center gap-1">
                    {hasVipAccess ? (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>Use</span>
                      </>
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
          </section>
        </div>
      </main>

      {/* New Project Name Dialog */}
      {showNewDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-project-dialog-title"
          onClick={() => setShowNewDialog(false)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            noValidate
            className="w-full max-w-sm rounded-xl bg-[#2A2E33] border border-[#3A3F45] shadow-2xl p-4 space-y-4"
          >
            <div className="space-y-1">
              <h3
                id="new-project-dialog-title"
                className="text-sm font-bold text-white"
              >
                New Project
              </h3>
              <p className="text-xs text-[#9AA0A6]">
                Enter a name for the new empty project.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-project-name-input"
                className="block text-xs font-semibold text-[#E8EAED]"
              >
                Project name
              </label>
              <input
                id="new-project-name-input"
                type="text"
                autoFocus
                value={newProjectName}
                onChange={(e) => {
                  setNewProjectName(e.target.value);
                  if (newProjectError) setNewProjectError(null);
                }}
                placeholder="e.g. Conveyor Control"
                className="w-full min-h-[48px] px-3 rounded-lg bg-[#1F2328] border border-[#3A3F45] focus:border-[#E8EAED] focus:outline-none text-sm text-white placeholder:text-[#9AA0A6]"
              />
            </div>

            {newProjectError && (
              <div
                role="alert"
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#1F2328] border border-[#4A5058] text-xs font-medium text-[#E8EAED]"
              >
                <AlertCircle className="w-4 h-4 text-[#E8EAED] shrink-0" />
                <span>{newProjectError}</span>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNewDialog(false)}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#E8EAED] text-xs font-bold cursor-pointer"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Project Dialog */}
      {pendingDeleteProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-project-dialog-title"
          onClick={() => setPendingDeleteProject(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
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
                  id="delete-project-dialog-title"
                  className="text-sm font-bold text-white"
                >
                  Delete this project?
                </h3>
                <p className="text-xs font-mono text-[#E8EAED] mt-0.5 break-words">
                  {pendingDeleteProject.name}
                </p>
              </div>
            </div>

            <p className="text-xs text-[#9AA0A6] leading-relaxed">
              This removes the project from your saved projects list and local storage. Other saved projects stay untouched.
            </p>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteProject(null)}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="delete-button flex-1 min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
