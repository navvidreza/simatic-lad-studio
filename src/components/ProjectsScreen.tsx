import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronRight,
  Cpu,
  FolderKanban,
  LogOut,
  Plus,
  Trash2,
  User,
} from 'lucide-react';
import { SavedProjectRecord } from '../types/plc';

interface ProjectsScreenProps {
  username: string;
  projects: SavedProjectRecord[];
  onCreateProject: (name: string) => void;
  onOpenProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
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
  onCreateProject,
  onOpenProject,
  onDeleteProject,
  onLogout,
}) => {
  const [showNewDialog, setShowNewDialog] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectError, setNewProjectError] = useState<string | null>(null);
  const [pendingDeleteProject, setPendingDeleteProject] =
    useState<SavedProjectRecord | null>(null);

  const openCreateDialog = () => {
    setNewProjectName('');
    setNewProjectError(null);
    setShowNewDialog(true);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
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

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-hidden flex flex-col bg-[#0f1722] text-slate-100">
      {/* Top Header */}
      <header className="w-full shrink-0 bg-[#111c2d] border-b border-[#263850]">
        <div className="w-full max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0d1726] border border-sky-500/40 flex items-center justify-center text-sky-400 shrink-0">
              <Cpu className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-slate-100 truncate">
                SIMATIC LAD Studio Mobile
              </h1>
              <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate">
                <User className="w-3 h-3 text-sky-400 shrink-0" />
                <span className="truncate">
                  Operator <span className="font-mono font-semibold text-sky-200">{username}</span>
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] px-3 rounded-lg bg-[#1b2b42] hover:bg-[#243753] text-slate-100 border border-[#344b69] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-sky-300 shrink-0" />
            <span>Log out</span>
          </button>
        </div>
      </header>

      {/* Main Projects Workspace */}
      <main className="flex-1 w-full overflow-y-auto tia-scroll">
        <div className="w-full max-w-4xl mx-auto px-4 py-6 space-y-6">
          {/* Primary Action + Section Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sky-300">
                <FolderKanban className="w-4 h-4 shrink-0" />
                <span className="text-xs font-semibold tracking-wide uppercase">Projects</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-100">
                PLC Workspace Projects
              </h2>
              <p className="text-xs sm:text-sm text-slate-400">
                Create a new empty project or open a saved SIMATIC S7 ladder program in the editor.
              </p>
            </div>

            <button
              type="button"
              onClick={openCreateDialog}
              className="min-h-[48px] px-5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white border border-sky-400/60 text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.98] shrink-0 whitespace-nowrap cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>New Project</span>
            </button>
          </div>

          {/* Saved Projects List */}
          <section aria-labelledby="saved-projects-heading" className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#223248] pb-2">
              <h3 id="saved-projects-heading" className="text-xs font-semibold text-slate-300">
                Saved Projects
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {projects.length} {projects.length === 1 ? 'project' : 'projects'}
              </span>
            </div>

            {projects.length === 0 ? (
              <div className="rounded-xl bg-[#15202e] border border-dashed border-[#2b405c] p-6 text-center space-y-3">
                <p className="text-sm text-slate-300 font-medium">
                  No saved projects yet.
                </p>
                <p className="text-xs text-slate-400">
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
                      className="w-full min-h-[76px] p-3.5 rounded-xl bg-[#15202e] border border-[#283b54] hover:border-sky-500/50 flex items-center justify-between gap-2.5 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="flex-1 min-w-0 min-h-[48px] text-left flex items-center justify-between gap-2 cursor-pointer group focus:outline-none"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm font-bold text-slate-100 group-hover:text-sky-200 truncate">
                            {proj.name}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            {subtitleText}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                            <span>
                              {nwCount} {nwCount === 1 ? 'network' : 'networks'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatUpdatedTime(proj.updatedAt)}</span>
                          </div>
                        </div>
                        <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-sky-300 shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setPendingDeleteProject(proj)}
                        aria-label={`Delete project ${proj.name}`}
                        title={`Delete ${proj.name}`}
                        className="min-h-[44px] px-3 rounded-lg bg-red-600/85 hover:bg-red-500 text-white border border-red-400/70 text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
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
        </div>
      </main>

      {/* New Project Name Dialog */}
      {showNewDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-project-dialog-title"
          onClick={() => setShowNewDialog(false)}
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            noValidate
            className="w-full max-w-sm rounded-xl bg-[#162336] border border-[#314a6b] shadow-2xl p-4 space-y-4"
          >
            <div className="space-y-1">
              <h3
                id="new-project-dialog-title"
                className="text-sm font-bold text-slate-100"
              >
                New Project
              </h3>
              <p className="text-xs text-slate-400">
                Enter a name for the new empty project.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-project-name-input"
                className="block text-xs font-semibold text-slate-300"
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
                className="w-full min-h-[48px] px-3 rounded-lg bg-[#0d1623] border border-[#2d4462] focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>

            {newProjectError && (
              <div
                role="alert"
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-950/70 border border-red-500/60 text-xs font-medium text-red-200"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{newProjectError}</span>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNewDialog(false)}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#1e3048] hover:bg-[#273d5b] text-slate-200 border border-[#365070] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white border border-sky-400/70 text-xs font-semibold cursor-pointer"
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
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl bg-[#162336] border border-[#314a6b] shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-red-600/20 border border-red-500/50 text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3
                  id="delete-project-dialog-title"
                  className="text-sm font-bold text-slate-100"
                >
                  Delete this project?
                </h3>
                <p className="text-xs font-mono text-sky-300 mt-0.5 break-words">
                  {pendingDeleteProject.name}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              This removes the project from your saved projects list and local storage. Other saved projects stay untouched.
            </p>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteProject(null)}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#1e3048] hover:bg-[#273d5b] text-slate-200 border border-[#365070] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white border border-red-400/70 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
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
