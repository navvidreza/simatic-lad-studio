import React from 'react';
import { ArrowLeft, Play, Square, Plus, Undo2, Redo2 } from 'lucide-react';

interface TopBarProps {
  isRunning: boolean;
  canUndo: boolean;
  canRedo: boolean;
  projectName?: string;
  onToggleRun: () => void;
  onNewNetwork: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onBackToProjects?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  isRunning,
  canUndo,
  canRedo,
  projectName,
  onToggleRun,
  onNewNetwork,
  onUndo,
  onRedo,
  onBackToProjects,
}) => {
  return (
    <header className="w-full shrink-0 bg-[#111c2d] border-b border-[#263850] select-none z-30">
      <div className="w-full max-w-6xl mx-auto px-2.5 sm:px-4 pt-1.5 pb-1.5 flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 md:gap-4">
        {/* Brand line with Back to Projects */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {onBackToProjects && (
              <button
                type="button"
                onClick={onBackToProjects}
                aria-label="Back to Projects"
                className="min-h-[36px] px-2.5 rounded-lg bg-[#192940] hover:bg-[#223756] text-sky-200 border border-[#314a6b] text-xs font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Projects</span>
              </button>
            )}
            <h1 className="text-[13px] sm:text-sm font-bold tracking-tight text-slate-100 truncate">
              {projectName || 'SIMATIC LAD Studio Mobile'}
            </h1>
          </div>
          <span className="md:hidden text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
            OB1 · {isRunning ? 'RUN' : 'STOP'}
          </span>
        </div>

        {/* Strictly four controls: RUN, New Network, Undo, Redo */}
        <div className="grid grid-cols-[1fr_1.15fr_auto_auto] md:flex md:items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onToggleRun}
            aria-pressed={isRunning}
            className={`min-h-[44px] px-3 rounded-lg font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer border ${
              isRunning
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/60 shadow-sm shadow-emerald-950/60'
                : 'bg-[#1b2b42] hover:bg-[#243753] text-slate-100 border-[#344b69]'
            }`}
          >
            {isRunning ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                <span>RUN</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                <span>RUN</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onNewNetwork}
            className="min-h-[44px] px-3 rounded-lg bg-[#1d314c] hover:bg-[#253f61] text-sky-100 border border-[#35537a] font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>New Network</span>
          </button>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className={`min-h-[44px] min-w-[44px] px-2.5 rounded-lg border flex items-center justify-center transition-colors whitespace-nowrap shrink-0 ${
              canUndo
                ? 'bg-[#192638] hover:bg-[#23344d] text-slate-100 border-[#2f435e] active:scale-[0.97] cursor-pointer'
                : 'bg-[#141e2d] text-slate-600 border-[#213044] cursor-not-allowed'
            }`}
          >
            <Undo2 className="w-4 h-4 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Y)"
            className={`min-h-[44px] min-w-[44px] px-2.5 rounded-lg border flex items-center justify-center transition-colors whitespace-nowrap shrink-0 ${
              canRedo
                ? 'bg-[#192638] hover:bg-[#23344d] text-slate-100 border-[#2f435e] active:scale-[0.97] cursor-pointer'
                : 'bg-[#141e2d] text-slate-600 border-[#213044] cursor-not-allowed'
            }`}
          >
            <Redo2 className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>
    </header>
  );
};
