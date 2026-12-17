import React from 'react';
import { BranchClosingInfo, getBoxPinLabel } from '../engine/plcEngine';
import { Check, GitMerge, Trash2, Unlink } from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import {
  translateBranchOptionDetail,
  translateBranchOptionLabel,
  translateBranchShortLabel,
} from '../i18n/translations';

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
  deleteLabel,
  onCloseAt,
  onUnclose,
  onDeleteBranch,
}) => {
  const { lang, t } = useI18n();
  const { branch, options, isClosed, currentLabel, pinContext } = info;
  const resolvedDeleteLabel = deleteLabel ?? t('edit.deleteBranch');
  const localizedCurrentLabel = translateBranchShortLabel(currentLabel, lang);

  const scopeLabel = pinContext
    ? t('branchClose.scopePin', {
        type: pinContext.owner.type,
        addr: pinContext.owner.address,
        pin: getBoxPinLabel(pinContext.owner.type, pinContext.pin),
      })
    : t('branchClose.mainRung');

  if (variant === 'compact') {
    return (
      <div className="w-full shrink-0 bg-[#19212C] border-t border-[#2B3644] px-2.5 py-2">
        <div className="w-full max-w-6xl mx-auto space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <GitMerge className="w-3.5 h-3.5 shrink-0 text-[#E8EAED]" />
              <span className="font-semibold text-white truncate">
                {t('branchClose.title')}
              </span>
              <span className="text-[10px] font-mono text-[#A7B0BC] hidden sm:inline">
                ({scopeLabel})
              </span>
            </div>
            <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded shrink-0 bg-[#2B3644] text-[#E8EAED] border border-[#3D4C5E]">
              {isClosed
                ? t('branchClose.closesBadge', { label: localizedCurrentLabel })
                : t('branchClose.openBadge')}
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
                    ? 'bg-[#2B3644] text-white border-[#E8EAED]'
                    : 'bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border-[#3D4C5E]'
                }`}
              >
                {opt.isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                <span>{translateBranchOptionLabel(opt.label, lang)}</span>
              </button>
            ))}

            {isClosed && (
              <button
                type="button"
                onClick={() => onUnclose(branch.id)}
                title={t('branchClose.uncloseTooltip')}
                className="min-h-[44px] px-2.5 rounded-lg border border-[#3D4C5E] bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>{t('branchClose.uncloseBtn')}</span>
              </button>
            )}

            {onDeleteBranch && (
              <button
                type="button"
                onClick={() => onDeleteBranch(branch.id)}
                className="delete-button min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>{resolvedDeleteLabel}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg bg-[#1E2733] border border-[#2B3644] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-white flex items-center gap-1.5">
            <GitMerge className="w-4 h-4 shrink-0 text-[#E8EAED]" />
            <span>{t('branchClose.title')}</span>
          </div>
          <p className="text-[11px] text-[#A7B0BC]">
            {scopeLabel} ·{' '}
            {isClosed
              ? t('branchClose.currentlyClosedHelp', { label: localizedCurrentLabel })
              : t('branchClose.currentlyOpenHelp')}
          </p>
        </div>

        <span className="text-[10px] font-mono font-semibold px-2 py-1 rounded shrink-0 bg-[#2B3644] text-[#E8EAED] border border-[#3D4C5E]">
          {isClosed
            ? t('branchClose.closesBadge', { label: localizedCurrentLabel })
            : t('branchClose.unclosedBadge')}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onCloseAt(branch.id, opt.splitCount)}
            className={`min-h-[44px] px-3 py-2 rounded-lg border text-start flex items-center justify-between gap-2 cursor-pointer transition-colors ${
              opt.isCurrent
                ? 'bg-[#2B3644] border-[#E8EAED] text-white'
                : 'bg-[#2B3644] hover:bg-[#364455] border-[#3D4C5E] text-[#E8EAED]'
            }`}
          >
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold truncate">
                {translateBranchOptionLabel(opt.label, lang)}
              </div>
              <div className="text-[10px] text-[#A7B0BC] truncate">
                {translateBranchOptionDetail(opt.detail, lang)}
              </div>
            </div>
            {opt.isCurrent ? (
              <span className="text-[10px] font-mono font-bold text-white flex items-center gap-0.5 shrink-0">
                <Check className="w-3.5 h-3.5" />
                <span>{t('branchClose.joined')}</span>
              </span>
            ) : (
              <span className="text-[10px] font-mono text-[#A7B0BC] shrink-0">
                {t('branchClose.closeHere')}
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
              className="min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Unlink className="w-3.5 h-3.5" />
              <span>{t('branchClose.uncloseBranchBtn')}</span>
            </button>
          )}
          {onDeleteBranch && (
            <button
              type="button"
              onClick={() => onDeleteBranch(branch.id)}
              className="delete-button min-h-[44px] px-3 rounded-lg bg-[#EF4444] hover:opacity-90 text-white border border-[#EF4444] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>{resolvedDeleteLabel}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
