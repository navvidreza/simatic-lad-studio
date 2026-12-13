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

interface UpgradeScreenProps {
  username: string;
  vipStatus: VipAccessStatus;
  reason?: string | null;
  onStartTrial: () => void;
  onClose?: () => void;
}

const VIP_BENEFITS = [
  {
    id: 'templates',
    title: 'Industrial Templates Library',
    description:
      'Ready-made circuits: Direct motor seal-in, Star-delta starter, Forward-reverse motor, Conveyor with sensors, and Traffic light timer sequence.',
    icon: Layers,
  },
  {
    id: 'json',
    title: 'JSON Project Export & Import',
    description:
      'Back up complete ladder projects, symbols, and word registers as .json files and restore them anytime.',
    icon: Sparkles,
  },
  {
    id: 'exports',
    title: 'PDF, PNG Image & STL Export',
    description:
      'Generate printable PDF reports, high-resolution ladder diagram PNG images, and view/copy STL code.',
    icon: FileText,
  },
  {
    id: 'simulation',
    title: 'Advanced PLC Simulation',
    description:
      'Step-by-step scan execution, simulation speed control (0.25x / 0.5x / 1x / 2x), and timestamped I/O history log during RUN.',
    icon: Activity,
  },
  {
    id: 'projects',
    title: 'Unlimited Projects',
    description:
      'Free accounts can save up to 3 projects. VIP unlocks unlimited projects across your workspace.',
    icon: FolderKanban,
  },
] as const;

function formatDate(ts: number | null): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export const UpgradeScreen: React.FC<UpgradeScreenProps> = ({
  username,
  vipStatus,
  reason,
  onStartTrial,
  onClose,
}) => {
  const isUnlocked = vipStatus.effectiveVip;

  return (
    <div className="space-y-3 text-[#E8EAED]">
      {/* Status Banner */}
      <div className="rounded-xl bg-[#2A2E33] border border-[#3A3F45] p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#3A3F45] border border-[#4A5058] flex items-center justify-center shrink-0">
              <Crown
                className={`w-4.5 h-4.5 ${isUnlocked ? 'text-[#22C55E]' : 'text-[#E8EAED]'}`}
              />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                {vipStatus.source === 'permanent'
                  ? 'VIP Account Active'
                  : vipStatus.trialActive
                    ? `7-Day Free Trial Active`
                    : vipStatus.trialExpired
                      ? 'Free Trial Expired — Upgrade to VIP'
                      : 'Upgrade to VIP'}
              </h3>
              <p className="text-[11px] text-[#9AA0A6] truncate">
                Account:{' '}
                <span className="font-mono font-semibold text-[#E8EAED]">{username}</span>
                {vipStatus.source === 'permanent' && ' · Unlimited VIP access'}
                {vipStatus.trialActive &&
                  ` · ${vipStatus.remainingDays} ${vipStatus.remainingDays === 1 ? 'day' : 'days'} remaining`}
                {vipStatus.source === 'none' && !vipStatus.trialExpired && ' · Free plan (max 3 projects)'}
              </p>
            </div>
          </div>

          {vipStatus.trialActive && (
            <span className="px-2 py-1 rounded-md bg-[#22C55E] text-white text-[11px] font-mono font-bold whitespace-nowrap shrink-0 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>{vipStatus.remainingDays}d left</span>
            </span>
          )}
          {vipStatus.source === 'permanent' && (
            <span className="px-2 py-1 rounded-md bg-[#22C55E] text-white text-[11px] font-mono font-bold whitespace-nowrap shrink-0">
              VIP
            </span>
          )}
          {!isUnlocked && (
            <span className="px-2 py-1 rounded-md bg-[#3A3F45] border border-[#4A5058] text-[#E8EAED] text-[11px] font-mono font-bold whitespace-nowrap shrink-0 flex items-center gap-1">
              <Lock className="w-3 h-3" />
              <span>FREE</span>
            </span>
          )}
        </div>

        {reason && !isUnlocked && (
          <div className="rounded-lg bg-[#1F2328] border border-[#4A5058] px-3 py-2 text-xs text-white flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-[#E8EAED] shrink-0" />
            <span>{reason}</span>
          </div>
        )}

        {/* 7-day trial status / CTA */}
        {!vipStatus.trialUsed && !isUnlocked && (
          <div className="rounded-lg bg-[#1F2328] border border-[#3A3F45] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-white">
                Try all VIP features free for 7 days
              </div>
              <p className="text-[11px] text-[#9AA0A6] leading-snug">
                One-time 7-day trial for this account. Unlocks templates, exports, advanced simulation, and unlimited projects.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartTrial}
              className="min-h-[44px] px-4 rounded-lg bg-[#22C55E] hover:opacity-90 text-white border border-[#22C55E] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Crown className="w-4 h-4 shrink-0" />
              <span>Start 7-Day Free Trial</span>
            </button>
          </div>
        )}

        {vipStatus.trialActive && vipStatus.trialExpiresAt && (
          <div className="rounded-lg bg-[#1F2328] border border-[#3A3F45] px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span className="text-[#E8EAED]">
              Trial active ·{' '}
              <strong className="text-white">
                {vipStatus.remainingDays} {vipStatus.remainingDays === 1 ? 'day' : 'days'} remaining
              </strong>
            </span>
            <span className="font-mono text-[11px] text-[#9AA0A6]">
              Ends {formatDate(vipStatus.trialExpiresAt)}
            </span>
          </div>
        )}

        {vipStatus.trialExpired && !isUnlocked && (
          <div className="rounded-lg bg-[#1F2328] border border-[#EF4444] px-3 py-2 text-xs text-[#E8EAED] flex items-center justify-between gap-2">
            <span>
              Your one-time 7-day free trial expired
              {vipStatus.trialExpiresAt ? ` on ${formatDate(vipStatus.trialExpiresAt)}` : ''}. VIP
              features are locked until upgraded by admin.
            </span>
            <span className="font-mono text-[11px] font-bold text-[#EF4444] shrink-0">
              0 days left
            </span>
          </div>
        )}
      </div>

      {/* Benefits list (with lock icons for non-VIP) */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-[#9AA0A6] px-0.5">
          VIP Benefits {isUnlocked ? '(Unlocked)' : '(Locked on Free Plan)'}
        </div>
        <div className="grid grid-cols-1 gap-2">
          {VIP_BENEFITS.map((benefit) => {
            const Icon = benefit.icon;
            return (
              <div
                key={benefit.id}
                className="rounded-xl bg-[#2A2E33] border border-[#3A3F45] p-3 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#23272C] border border-[#3A3F45] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4 text-[#E8EAED]" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-bold text-white">{benefit.title}</div>
                    <p className="text-[11px] text-[#9AA0A6] leading-snug">
                      {benefit.description}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2 py-1 rounded-md border text-[10px] font-mono font-bold shrink-0 flex items-center gap-1 ${
                    isUnlocked
                      ? 'bg-[#22C55E] border-[#22C55E] text-white'
                      : 'bg-[#1F2328] border-[#4A5058] text-[#9AA0A6]'
                  }`}
                >
                  {isUnlocked ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" />
                      <span>UNLOCKED</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3 h-3" />
                      <span>LOCKED</span>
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
        <div className="rounded-xl bg-[#2A2E33] border border-[#3A3F45] p-3 space-y-2">
          <div className="text-xs font-semibold text-white">
            Permanent VIP Activation (Admin Approval)
          </div>
          <p className="text-[11px] text-[#9AA0A6] leading-snug">
            VIP status is granted only by an administrator. Message Navid or Matin on Telegram to upgrade your account permanently.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <a
              href="https://t.me/Varaleader"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] border border-[#4A5058] text-xs font-semibold text-white flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>@Varaleader</span>
            </a>
            <a
              href="https://t.me/mat4815"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] border border-[#4A5058] text-xs font-semibold text-white flex items-center justify-center gap-1.5"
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
          className="w-full min-h-[44px] px-4 rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold cursor-pointer"
        >
          Close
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
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Upgrade to VIP"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90dvh] rounded-2xl bg-[#23272C] border border-[#3A3F45] shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#3A3F45] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Crown className="w-4 h-4 text-[#E8EAED] shrink-0" />
            <span className="text-sm font-bold text-white truncate">
              SIMATIC LAD Studio VIP
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upgrade screen"
            className="min-h-[40px] min-w-[40px] rounded-lg bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] flex items-center justify-center cursor-pointer"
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
