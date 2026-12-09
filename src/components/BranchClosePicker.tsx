import React from 'react';
import { BranchClosingInfo, getBoxPinLabel } from '../engine/plcEngine';
import { Check, GitMerge, Trash2, Unlink } from 'lucide-react';

interface BranchClosePickerProps {
  info: BranchClosingInfo;
  variant?: 'compact' | 'full';
  deleteLabel?: string;
  onCloseAt: (branchId: string, splitCount: number) => void;
  onUnclose: (branchId: string) => void;
  onDeleteBranch?: (branchId: string) => void;
}

export const BranchClosePicker: React.FC<BranchClosePickerProps> = ({
  info,
  variant = 'full',
  deleteLabel = 'Delete Branch',
  onCloseAt,
  onUnclose,
  onDeleteBranch,
}) => {
  const { branch, options, isClosed, currentLabel, pinContext } = info;
  const scopeLabel = pinContext
    ? `${pinContext.owner.type} ${pinContext.owner.address} · ${getBoxPinLabel(pinContext.owner.type, pinContext.pin)} Pin`
    : 'Main Rung';

  if (variant === 'compact') {
    return (
      <div className="w-full shrink-0 bg-[#121f30] border-t border-[#2c4361] px-2.5 py-2">
        <div className="w-full max-w-6xl mx-auto space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <GitMerge
                className={`w-3.5 h-3.5 shrink-0 ${
                  isClosed ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <span className="font-semibold text-slate-100 truncate">
                Close branch / Connect to…
              </span>
              <span className="text-[10px] font-mono text-slate-400 hidden sm:inline">
                ({scopeLabel})
              </span>
            </div>
            <span
              className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                isClosed
                  ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-600/40'
                  : 'bg-amber-950/70 text-amber-300 border border-amber-500/50'
              }`}
            >
              {isClosed ? `Closes ${currentLabel}` : 'Open (unclosed)'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onCloseAt(branch.id, opt.splitCount)}
                className={`min-h-[44px] px-3 rounded-lg border text-xs font-mono font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  opt.isCurrent
                    ? 'bg-emerald-600 text-white border-emerald-400 shadow-sm'
                    : 'bg-[#1a2b40] hover:bg-[#233852] text-slate-100 border-[#344e70]'
                }`}
              >
                {opt.isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                <span>{opt.label}</span>
              </button>
            ))}

            {isClosed && (
              <button
                type="button"
                onClick={() => onUnclose(branch.id)}
                title="Disconnect branch end (keep open)"
                className="min-h-[44px] px-2.5 rounded-lg border border-amber-600/50 bg-amber-950/40 hover:bg-amber-900/50 text-amber-200 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>Unclose</span>
              </button>
            )}

            {onDeleteBranch && (
              <button
                type="button"
                onClick={() => onDeleteBranch(branch.id)}
                className="min-h-[44px] px-3 rounded-lg bg-red-600/90 hover:bg-red-500 text-white border border-red-400/70 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>{deleteLabel}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg bg-[#0f1824] border border-[#2a405d] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
            <GitMerge
              className={`w-4 h-4 shrink-0 ${
                isClosed ? 'text-emerald-400' : 'text-amber-400'
              }`}
            />
            <span>Close branch / Connect to…</span>
          </div>
          <p className="text-[11px] text-slate-400">
            {scopeLabel} ·{' '}
            {isClosed
              ? `Currently closes ${currentLabel}. Tap any point below to move it.`
              : 'Branch is open and does not energize anything until you connect it.'}
          </p>
        </div>

        <span
          className={`text-[10px] font-mono font-semibold px-2 py-1 rounded shrink-0 ${
            isClosed
              ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-600/40'
              : 'bg-amber-950/70 text-amber-300 border border-amber-500/50'
          }`}
        >
          {isClosed ? `Closes ${currentLabel}` : 'Unclosed'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onCloseAt(branch.id, opt.splitCount)}
            className={`min-h-[44px] px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
              opt.isCurrent
                ? 'bg-emerald-600/25 border-emerald-400 text-emerald-100 ring-1 ring-emerald-400/60'
                : 'bg-[#172538] hover:bg-[#1f324b] border-[#2e4664] text-slate-100'
            }`}
          >
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold truncate">
                {opt.label}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {opt.detail}
              </div>
            </div>
            {opt.isCurrent ? (
              <span className="text-[10px] font-mono font-bold text-emerald-300 flex items-center gap-0.5 shrink-0">
                <Check className="w-3.5 h-3.5" />
                <span>Joined</span>
              </span>
            ) : (
              <span className="text-[10px] font-mono text-sky-300 shrink-0">
                Close here
              </span>
            )}
          </button>
        ))}
      </div>

      {(isClosed || onDeleteBranch) && (
        <div className="pt-0.5 flex items-center justify-end gap-2 flex-wrap">
          {isClosed && (
            <button
              type="button"
              onClick={() => onUnclose(branch.id)}
              className="min-h-[44px] px-3 rounded-lg bg-amber-950/40 hover:bg-amber-900/60 text-amber-200 border border-amber-600/50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Unlink className="w-3.5 h-3.5" />
              <span>Unclose Branch</span>
            </button>
          )}
          {onDeleteBranch && (
            <button
              type="button"
              onClick={() => onDeleteBranch(branch.id)}
              className="min-h-[44px] px-3 rounded-lg bg-red-600/90 hover:bg-red-500 text-white border border-red-400/70 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>{deleteLabel}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
