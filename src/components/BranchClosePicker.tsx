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
      <div className="w-full shrink-0 bg-[#23272C] border-t border-[#3A3F45] px-2.5 py-2">
        <div className="w-full max-w-6xl mx-auto space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <GitMerge className="w-3.5 h-3.5 shrink-0 text-[#E8EAED]" />
              <span className="font-semibold text-white truncate">
                Close branch / Connect to…
              </span>
              <span className="text-[10px] font-mono text-[#9AA0A6] hidden sm:inline">
                ({scopeLabel})
              </span>
            </div>
            <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded shrink-0 bg-[#3A3F45] text-[#E8EAED] border border-[#4A5058]">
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
                    ? 'bg-[#3A3F45] text-white border-[#E8EAED]'
                    : 'bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border-[#4A5058]'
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
                className="min-h-[44px] px-2.5 rounded-lg border border-[#4A5058] bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>Unclose</span>
              </button>
            )}

            {onDeleteBranch && (
              <button
                type="button"
                onClick={() => onDeleteBranch(branch.id)}
                className="delete-button min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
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
    <div className="rounded-lg bg-[#2A2E33] border border-[#3A3F45] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-white flex items-center gap-1.5">
            <GitMerge className="w-4 h-4 shrink-0 text-[#E8EAED]" />
            <span>Close branch / Connect to…</span>
          </div>
          <p className="text-[11px] text-[#9AA0A6]">
            {scopeLabel} ·{' '}
            {isClosed
              ? `Currently closes ${currentLabel}. Tap any point below to move it.`
              : 'Branch is open and does not energize anything until you connect it.'}
          </p>
        </div>

        <span className="text-[10px] font-mono font-semibold px-2 py-1 rounded shrink-0 bg-[#3A3F45] text-[#E8EAED] border border-[#4A5058]">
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
                ? 'bg-[#3A3F45] border-[#E8EAED] text-white'
                : 'bg-[#3A3F45] hover:bg-[#464C54] border-[#4A5058] text-[#E8EAED]'
            }`}
          >
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold truncate">
                {opt.label}
              </div>
              <div className="text-[10px] text-[#9AA0A6] truncate">
                {opt.detail}
              </div>
            </div>
            {opt.isCurrent ? (
              <span className="text-[10px] font-mono font-bold text-white flex items-center gap-0.5 shrink-0">
                <Check className="w-3.5 h-3.5" />
                <span>Joined</span>
              </span>
            ) : (
              <span className="text-[10px] font-mono text-[#9AA0A6] shrink-0">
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
              className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Unlink className="w-3.5 h-3.5" />
              <span>Unclose Branch</span>
            </button>
          )}
          {onDeleteBranch && (
            <button
              type="button"
              onClick={() => onDeleteBranch(branch.id)}
              className="delete-button min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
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
