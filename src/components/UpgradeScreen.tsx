import React from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Crown,
  FileText,
  FolderKanban,
  Layers,
  Lock,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { VipAccessStatus } from '../types/plc';
import { useI18n } from '../i18n/LanguageContext';

interface UpgradeScreenProps {
  username: string;
  vipStatus: VipAccessStatus;
  reason?: string | null;
  onStartTrial: () => void;
  onClose?: () => void;
}

const VIP_BENEFIT_DEFS = [
  {
    // Vara AI: permanent VIP/admin only; stays locked during the trial.
    id: 'ai',
    titleKey: 'upgrade.benefit.ai.title',
    descKey: 'upgrade.benefit.ai.desc',
    icon: Sparkles,
    permanentOnly: true,
  },
  {
    id: 'templates',
    titleKey: 'upgrade.benefit.templates.title',
    descKey: 'upgrade.benefit.templates.desc',
    icon: Layers,
  },
  {
    id: 'json',
    titleKey: 'upgrade.benefit.json.title',
    descKey: 'upgrade.benefit.json.desc',
    icon: Sparkles,
  },
  {
    id: 'exports',
    titleKey: 'upgrade.benefit.exports.title',
    descKey: 'upgrade.benefit.exports.desc',
    icon: FileText,
  },
  {
    id: 'simulation',
    titleKey: 'upgrade.benefit.simulation.title',
    descKey: 'upgrade.benefit.simulation.desc',
    icon: Activity,
  },
  {
    id: 'projects',
    titleKey: 'upgrade.benefit.projects.title',
    descKey: 'upgrade.benefit.projects.desc',
    icon: FolderKanban,
  },
] as const;

export const UpgradeScreen: React.FC<UpgradeScreenProps> = ({
  username,
  vipStatus,
  reason,
  onStartTrial,
  onClose,
}) => {
  const { t, formatDate } = useI18n();
  const isUnlocked = vipStatus.effectiveVip;
  const dayUnit = vipStatus.remainingDays === 1 ? t('profile.dayOne') : t('profile.dayMany');

  return (
    <div className="space-y-3 text-[#E8EAED]">
      {/* Status Banner */}
      <div className="rounded-xl bg-[#1E2733] border border-[#2B3644] p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#2B3644] border border-[#3D4C5E] flex items-center justify-center shrink-0">
              <Crown
                className={`w-4.5 h-4.5 ${isUnlocked ? 'text-[#22C55E]' : 'text-[#E8EAED]'}`}
              />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                {vipStatus.source === 'permanent'
                  ? t('upgrade.titleActive')
                  : vipStatus.trialActive
                    ? t('upgrade.titleTrial')
                    : vipStatus.trialExpired
                      ? t('upgrade.titleExpired')
                      : t('upgrade.titleDefault')}
              </h3>
              <p className="text-[11px] text-[#A7B0BC] truncate">
                {t('upgrade.accountPrefix')}{' '}
                <span dir="ltr" className="font-mono font-semibold text-[#E8EAED]">
                  {username}
                </span>
                {vipStatus.source === 'permanent' && t('upgrade.unlimitedSuffix')}
                {vipStatus.trialActive &&
                  t('upgrade.trialRemainingSuffix', {
                    days: vipStatus.remainingDays,
                    unit: dayUnit,
                  })}
                {vipStatus.source === 'none' &&
                  !vipStatus.trialExpired &&
                  t('upgrade.freePlanSuffix')}
              </p>
            </div>
          </div>

          {vipStatus.trialActive && (
            <span className="px-2 py-1 rounded-md bg-[#22C55E] text-white text-[11px] font-mono font-bold whitespace-nowrap shrink-0 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>{t('upgrade.daysLeftBadge', { days: vipStatus.remainingDays })}</span>
            </span>
          )}
          {vipStatus.source === 'permanent' && (
            <span className="px-2 py-1 rounded-md bg-[#22C55E] text-white text-[11px] font-mono font-bold whitespace-nowrap shrink-0">
              {t('profile.vipTag')}
            </span>
          )}
          {!isUnlocked && (
            <span className="px-2 py-1 rounded-md bg-[#2B3644] border border-[#3D4C5E] text-[#E8EAED] text-[11px] font-mono font-bold whitespace-nowrap shrink-0 flex items-center gap-1">
              <Lock className="w-3 h-3" />
              <span>{t('upgrade.freeBadge')}</span>
            </span>
          )}
        </div>

        {reason && vipStatus.source !== 'permanent' && (
          <div className="rounded-lg bg-[#131922] border border-[#3D4C5E] px-3 py-2 text-xs text-white flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-[#E8EAED] shrink-0" />
            <span>{reason}</span>
          </div>
        )}

        {/* 1-day trial status / CTA */}
        {!vipStatus.trialUsed && !isUnlocked && (
          <div className="rounded-lg bg-[#131922] border border-[#2B3644] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-white">
                {t('upgrade.trialCtaTitle')}
              </div>
              <p className="text-[11px] text-[#A7B0BC] leading-snug">
                {t('upgrade.trialCtaDesc')}
              </p>
            </div>
            <button
              type="button"
              onClick={onStartTrial}
              className="min-h-[44px] px-4 rounded-lg bg-[#22C55E] hover:opacity-90 text-white border border-[#22C55E] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Crown className="w-4 h-4 shrink-0" />
              <span>{t('upgrade.trialCtaBtn')}</span>
            </button>
          </div>
        )}

        {vipStatus.trialActive && vipStatus.trialExpiresAt && (
          <div className="rounded-lg bg-[#131922] border border-[#2B3644] px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span className="text-[#E8EAED]">
              {t('upgrade.trialActiveLabel')}{' '}
              <strong className="text-white">
                {vipStatus.remainingDays} {dayUnit}
              </strong>
            </span>
            <span className="font-mono text-[11px] text-[#A7B0BC]">
              {t('upgrade.trialEnds', { date: formatDate(vipStatus.trialExpiresAt) })}
            </span>
          </div>
        )}

        {vipStatus.trialExpired && !isUnlocked && (
          <div className="rounded-lg bg-[#131922] border border-[#EF4444] px-3 py-2 text-xs text-[#E8EAED] flex items-center justify-between gap-2">
            <span>
              {t('upgrade.trialExpiredMsg', {
                onDate: vipStatus.trialExpiresAt
                  ? t('upgrade.trialExpiredOnDate', {
                      date: formatDate(vipStatus.trialExpiresAt),
                    })
                  : '',
              })}
            </span>
            <span className="font-mono text-[11px] font-bold text-[#EF4444] shrink-0">
              {t('upgrade.zeroDaysLeft')}
            </span>
          </div>
        )}
      </div>

      {/* Benefits list (with lock icons for non-VIP) */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-[#A7B0BC] px-0.5">
          {t('upgrade.benefitsHeader', {
            state: isUnlocked ? t('upgrade.stateUnlocked') : t('upgrade.stateLocked'),
          })}
        </div>
        <div className="grid grid-cols-1 gap-2">
          {VIP_BENEFIT_DEFS.map((benefit) => {
            const Icon = benefit.icon;
            const benefitUnlocked =
              'permanentOnly' in benefit && benefit.permanentOnly
                ? vipStatus.source === 'permanent'
                : isUnlocked;
            return (
              <div
                key={benefit.id}
                className="rounded-xl bg-[#1E2733] border border-[#2B3644] p-3 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#19212C] border border-[#2B3644] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4 text-[#E8EAED]" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-bold text-white">{t(benefit.titleKey)}</div>
                    <p className="text-[11px] text-[#A7B0BC] leading-snug">
                      {t(benefit.descKey)}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2 py-1 rounded-md border text-[10px] font-mono font-bold shrink-0 flex items-center gap-1 ${
                    benefitUnlocked
                      ? 'bg-[#22C55E] border-[#22C55E] text-white'
                      : 'bg-[#131922] border-[#3D4C5E] text-[#A7B0BC]'
                  }`}
                >
                  {benefitUnlocked ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{t('upgrade.unlockedBadge')}</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3 h-3" />
                      <span>{t('upgrade.lockedBadge')}</span>
                    </>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Permanent VIP upgrade contact */}
      {vipStatus.source !== 'permanent' && (
        <div className="rounded-xl bg-[#1E2733] border border-[#2B3644] p-3 space-y-2">
          <div className="text-xs font-semibold text-white">
            {t('upgrade.permContactTitle')}
          </div>
          <p className="text-[11px] text-[#A7B0BC] leading-snug">
            {t('upgrade.permContactDesc')}
          </p>
          <div className="grid grid-cols-2 gap-2" dir="ltr">
            <a
              href="https://t.me/Varaleader"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] border border-[#3D4C5E] text-xs font-semibold text-white flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>@Varaleader</span>
            </a>
            <a
              href="https://t.me/mat4815"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] border border-[#3D4C5E] text-xs font-semibold text-white flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>@mat4815</span>
            </a>
          </div>
        </div>
      )}

      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] px-4 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold cursor-pointer"
        >
          {t('upgrade.close')}
        </button>
      )}
    </div>
  );
};

interface UpgradeModalProps extends UpgradeScreenProps {
  onClose: () => void;
}

export const UpgradeModal: React.FC<UpgradeModalProps> = ({
  username,
  vipStatus,
  reason,
  onStartTrial,
  onClose,
}) => {
  const { t } = useI18n();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('upgrade.titleDefault')}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90dvh] rounded-2xl bg-[#19212C] border border-[#2B3644] shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#2B3644] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Crown className="w-4 h-4 text-[#E8EAED] shrink-0" />
            <span className="text-sm font-bold text-white truncate">
              {t('upgrade.modalTitle')}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('upgrade.closeAria')}
            className="min-h-[40px] min-w-[40px] rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto tia-scroll p-3.5 sm:p-4">
          <UpgradeScreen
            username={username}
            vipStatus={vipStatus}
            reason={reason}
            onStartTrial={onStartTrial}
            onClose={onClose}
          />
        </div>
      </div>
    </div>
  );
};
