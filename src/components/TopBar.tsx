import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Play,
  Square,
  Plus,
  Undo2,
  Redo2,
  Menu,
} from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';

interface TopBarProps {
  isRunning: boolean;
  blockingErrorCount?: number;
  blockingWarningCount?: number;
  canUndo: boolean;
  canRedo: boolean;
  projectName?: string;
  username?: string;
  hasVipAccess?: boolean;
  onToggleRun: () => void;
  onNewNetwork: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onBackToProjects?: () => void;
  onOpenProfile?: () => void;
  menuActive?: boolean;
  onOpenMenu?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  isRunning,
  blockingErrorCount = 0,
  blockingWarningCount = 0,
  canUndo,
  canRedo,
  projectName,
  username,
  hasVipAccess = false,
  onToggleRun,
  onNewNetwork,
  onUndo,
  onRedo,
  onBackToProjects,
  onOpenProfile,
  menuActive = false,
  onOpenMenu,
}) => {
  const { t, isRtl } = useI18n();
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;
  const avatarInitial = (username?.trim()[0] || 'U').toUpperCase();
  const totalBlockingIssues = blockingErrorCount + blockingWarningCount;
  const isRunBlocked = !isRunning && totalBlockingIssues > 0;
  const hasBlockingErrors = blockingErrorCount > 0;
  const profileButton = onOpenProfile ? (
    <button
      type="button"
      onClick={onOpenProfile}
      aria-label={t('projects.openProfileAria')}
      title={t('projects.profileTitle')}
      className={`w-9 h-9 rounded-full bg-[#2B3644] hover:bg-[#364455] text-xs font-bold text-white border border-[#3D4C5E] flex items-center justify-center shrink-0 cursor-pointer transition-colors ${hasVipAccess ? 'vip-avatar-ring' : ''}`}
    >
      <span>{avatarInitial}</span>
    </button>
  ) : null;

  return (
    <header className="pt-safe w-full shrink-0 bg-[#19212C] border-b border-[#2B3644] select-none z-30">
      <div className="w-full max-w-6xl mx-auto px-2.5 sm:px-4 pt-1.5 pb-1.5 flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 md:gap-4">
        {/* Brand line: English/LTR places Profile on the far left before Menu and Projects.
            Persian/RTL keeps the original layout (Menu top-left, Profile top-right).
            Text inside buttons keeps its own direction. */}
        <div dir="ltr" className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {!isRtl && profileButton}
            {onOpenMenu && (
              <button
                type="button"
                onClick={onOpenMenu}
                aria-pressed={menuActive}
                aria-label={t('nav.menu')}
                className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                  menuActive
                    ? 'bg-[#E8EAED] text-[#131922] border-[#E8EAED]'
                    : 'bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border-[#3D4C5E]'
                }`}
              >
                <Menu className="w-4 h-4 shrink-0" />
                <span>{t('nav.menu')}</span>
              </button>
            )}
            {onBackToProjects && (
              <button
                type="button"
                onClick={onBackToProjects}
                aria-label={t('topbar.backToProjects')}
                className="min-h-[36px] px-2.5 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <BackIcon className="w-3.5 h-3.5 shrink-0 text-[#E8EAED]" />
                <span>{t('topbar.projects')}</span>
              </button>
            )}
            <h1 className="text-[13px] sm:text-sm font-bold tracking-tight text-white truncate min-w-0">
              {projectName || 'SIMATIC LAD Studio Mobile'}
            </h1>
          </div>
          <div className={isRtl ? 'flex items-center gap-2 shrink-0' : 'flex items-center gap-2 shrink-0 md:hidden'}>
            <span
              dir={isRtl ? 'rtl' : 'ltr'}
              className="md:hidden text-[11px] font-mono tabular-nums text-[#A7B0BC] whitespace-nowrap shrink-0"
            >
              <span dir="ltr">OB1</span> · {isRunning ? t('topbar.run') : t('topbar.stop')}
            </span>
            {isRtl && profileButton}
          </div>
        </div>

        {/* Strictly four controls: RUN, New Network, Undo, Redo */}
        <div className="grid grid-cols-[1fr_1.15fr_auto_auto] md:flex md:items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onToggleRun}
            aria-pressed={isRunning}
            aria-label={
              isRunning
                ? t('topbar.stop')
                : isRunBlocked
                  ? t('app.runBlockedAria', { count: totalBlockingIssues })
                  : t('topbar.run')
            }
            title={
              isRunning
                ? t('topbar.stop')
                : isRunBlocked
                  ? t('app.runBlockedAria', { count: totalBlockingIssues })
                  : t('topbar.run')
            }
            dir={isRtl ? 'rtl' : 'ltr'}
            className={`min-h-[44px] px-3 rounded-lg font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all hover:opacity-95 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer border text-white ${
              isRunning
                ? 'bg-[#EF4444] border-[#EF4444]'
                : isRunBlocked
                  ? hasBlockingErrors
                    ? 'bg-[#1E2733] border-[#EF4444]/85 hover:bg-[#26303D]'
                    : 'bg-[#1E2733] border-amber-400/85 hover:bg-[#26303D]'
                  : 'run-button bg-[#22C55E] border-[#22C55E]'
            }`}
          >
            {/* The button shows the ACTION: STOP while running, RUN while stopped. */}
            {isRunning ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current shrink-0 text-white" />
                <span>{t('topbar.stop')}</span>
              </>
            ) : isRunBlocked ? (
              <>
                {hasBlockingErrors ? (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#EF4444]" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                )}
                <span>{t('topbar.run')}</span>
                <span
                  dir="ltr"
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold leading-none tabular-nums ${
                    hasBlockingErrors
                      ? 'bg-[#EF4444]/20 border border-[#EF4444]/50 text-red-200'
                      : 'bg-amber-500/20 border border-amber-400/50 text-amber-200'
                  }`}
                >
                  {totalBlockingIssues}
                </span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current shrink-0 text-white" />
                <span>{t('topbar.run')}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onNewNetwork}
            className="min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0 text-[#E8EAED]" />
            <span>{t('topbar.newNetwork')}</span>
          </button>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label={t('topbar.undo')}
            title={t('topbar.undoTitle')}
            className={`min-h-[44px] min-w-[44px] px-2.5 rounded-lg border flex items-center justify-center transition-all ${
              canUndo
                ? 'bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border-[#3D4C5E] active:scale-[0.97] cursor-pointer'
                : 'bg-[#1E2733] text-[#7E8B9C] border-[#2B3644] cursor-not-allowed'
            }`}
          >
            <Undo2 className="w-4 h-4 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label={t('topbar.redo')}
            title={t('topbar.redoTitle')}
            className={`min-h-[44px] min-w-[44px] px-2.5 rounded-lg border flex items-center justify-center transition-all ${
              canRedo
                ? 'bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border-[#3D4C5E] active:scale-[0.97] cursor-pointer'
                : 'bg-[#1E2733] text-[#7E8B9C] border-[#2B3644] cursor-not-allowed'
            }`}
          >
            <Redo2 className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>
    </header>
  );
};
