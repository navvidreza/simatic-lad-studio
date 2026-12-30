import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  AtSign,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  LogOut,
  Mail,
  MessageCircle,
  Moon,
  Send,
  Sun,
  ShieldCheck,
  User,
  XCircle,
} from 'lucide-react';
import { AuthSession, ProfileChangeRequest, SchematicTheme, VipAccessStatus } from '../types/plc';
import { ADMIN_PANEL_URL, apiUrl } from '../config';
import { useI18n } from '../i18n/LanguageContext';
import { translateServerMessage } from '../i18n/translations';

interface ProfileScreenProps {
  session: AuthSession;
  vipStatus: VipAccessStatus;
  onBack: () => void;
  onLogout: () => void;
  onStartTrial: () => void;
  onOpenUpgrade: (reason?: string) => void;
  onSessionUpdated: (next: AuthSession) => void;
  appTheme: SchematicTheme;
  onChangeAppTheme: (theme: SchematicTheme) => void;
}

const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;
const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  session,
  vipStatus,
  onBack,
  onLogout,
  onStartTrial,
  onOpenUpgrade,
  onSessionUpdated,
  appTheme,
  onChangeAppTheme,
}) => {
  const { lang, isRtl, setLang, t, formatDate, formatDateTime } = useI18n();

  const isBuiltinAdmin =
    Boolean(session.isBuiltinAdmin) || session.status === 'admin';
  const isLocalOnlyToken =
    session.token.startsWith('local_') || session.token.startsWith('offline_');
  const isPermanentVip = vipStatus.source === 'permanent' || session.isVip;

  // Admin-approved username / Gmail change-request state
  const [newUsername, setNewUsername] = useState(session.username);
  const [newGmail, setNewGmail] = useState(session.gmail ?? '');
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [withdrawingRequest, setWithdrawingRequest] = useState(false);
  const [requestFeedback, setRequestFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordEmailCode, setPasswordEmailCode] = useState('');
  const [sendingPasswordCode, setSendingPasswordCode] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  // VIP request state
  const [requestingVip, setRequestingVip] = useState(false);
  const [vipFeedback, setVipFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    setNewUsername(session.username);
  }, [session.username]);

  useEffect(() => {
    setNewGmail(session.gmail ?? '');
  }, [session.gmail]);

  const sessionRef = React.useRef(session);
  const onSessionUpdatedRef = React.useRef(onSessionUpdated);
  sessionRef.current = session;
  onSessionUpdatedRef.current = onSessionUpdated;

  // Refresh live profile & latest change-request info from /api/auth/me when opening Profile
  useEffect(() => {
    if (!session.token || isLocalOnlyToken) return;
    let cancelled = false;
    const loadProfile = async () => {
      try {
        const res = await fetch(apiUrl('/api/auth/me'), {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        if (cancelled || !res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          username?: string;
          fullName?: string;
          gmail?: string | null;
          isVip?: boolean;
          vipRequested?: boolean;
          vipRequestedAt?: number | null;
          status?: string;
          expiresAt?: number | null;
          isBuiltinAdmin?: boolean;
          profileChangeRequest?: AuthSession['profileChangeRequest'];
        } | null;
        if (!data || typeof data.username !== 'string') return;
        const current = sessionRef.current;
        const nextSession: AuthSession = {
          ...current,
          username: data.username,
          accountKey: data.username.trim().toLowerCase(),
          isVip: typeof data.isVip === 'boolean' ? data.isVip : current.isVip,
          fullName: typeof data.fullName === 'string' ? data.fullName : current.fullName,
          gmail: data.gmail !== undefined ? data.gmail : current.gmail,
          vipRequested:
            typeof data.vipRequested === 'boolean'
              ? data.vipRequested
              : current.vipRequested,
          vipRequestedAt:
            data.vipRequestedAt !== undefined
              ? data.vipRequestedAt
              : current.vipRequestedAt,
          status: typeof data.status === 'string' ? data.status : current.status,
          expiresAt: data.expiresAt !== undefined ? data.expiresAt : current.expiresAt,
          isBuiltinAdmin:
            typeof data.isBuiltinAdmin === 'boolean'
              ? data.isBuiltinAdmin
              : current.isBuiltinAdmin,
          profileChangeRequest:
            data.profileChangeRequest !== undefined
              ? data.profileChangeRequest
              : current.profileChangeRequest,
        };
        if (
          nextSession.username !== current.username ||
          nextSession.fullName !== current.fullName ||
          nextSession.gmail !== current.gmail ||
          nextSession.isVip !== current.isVip ||
          nextSession.vipRequested !== current.vipRequested ||
          nextSession.vipRequestedAt !== current.vipRequestedAt ||
          nextSession.status !== current.status ||
          nextSession.expiresAt !== current.expiresAt ||
          nextSession.isBuiltinAdmin !== current.isBuiltinAdmin ||
          JSON.stringify(nextSession.profileChangeRequest ?? null) !==
            JSON.stringify(current.profileChangeRequest ?? null)
        ) {
          onSessionUpdatedRef.current(nextSession);
        }
      } catch {
        // Offline / unreachable server: keep existing cached session info
      }
    };
    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [session.token, isLocalOnlyToken]);

  const latestRequest = session.profileChangeRequest ?? null;
  const hasPendingRequest = latestRequest?.status === 'pending';

  const handleSubmitChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRequest) return;
    if (isLocalOnlyToken) {
      setRequestFeedback({
        kind: 'err',
        text: t('profile.errOfflineRequest'),
      });
      return;
    }
    if (hasPendingRequest) {
      setRequestFeedback({
        kind: 'err',
        text: t('profile.errAlreadyPending'),
      });
      return;
    }

    const trimmedUsername = newUsername.trim().toLowerCase();
    const trimmedGmail = newGmail.trim().toLowerCase();
    const currentUsername = session.username.trim().toLowerCase();
    const currentGmail = (session.gmail ?? '').trim().toLowerCase();

    if (trimmedUsername && !USERNAME_REGEX.test(trimmedUsername)) {
      setRequestFeedback({
        kind: 'err',
        text: t('profile.errUsernameFormat'),
      });
      return;
    }
    if (trimmedGmail && !GMAIL_REGEX.test(trimmedGmail)) {
      setRequestFeedback({
        kind: 'err',
        text: t('profile.errGmailFormat'),
      });
      return;
    }

    const usernameChanged = Boolean(trimmedUsername) && trimmedUsername !== currentUsername;
    const gmailChanged = Boolean(trimmedGmail) && trimmedGmail !== currentGmail;

    if (!usernameChanged && !gmailChanged) {
      setRequestFeedback({
        kind: 'err',
        text: t('profile.errNoDiff'),
      });
      return;
    }

    setSubmittingRequest(true);
    setRequestFeedback(null);
    try {
      const payload: Record<string, string> = {};
      if (usernameChanged) payload.username = trimmedUsername;
      if (gmailChanged) payload.gmail = trimmedGmail;

      const res = await fetch(apiUrl('/api/auth/profile-change-request'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        message?: string;
        profileChangeRequest?: ProfileChangeRequest | null;
      } | null;

      if (!res.ok || !data?.profileChangeRequest) {
        setRequestFeedback({
          kind: 'err',
          text: data?.error
            ? translateServerMessage(data.error, lang)
            : t('profile.errSubmitRequestHttp', { status: res.status }),
        });
        return;
      }

      onSessionUpdated({
        ...session,
        profileChangeRequest: data.profileChangeRequest,
      });
      setRequestFeedback({
        kind: 'ok',
        text: data.message
          ? translateServerMessage(data.message, lang)
          : t('profile.okRequestSubmitted'),
      });
    } catch {
      setRequestFeedback({
        kind: 'err',
        text: t('profile.errServerReach'),
      });
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleWithdrawRequest = async () => {
    if (withdrawingRequest || !hasPendingRequest) return;
    if (isLocalOnlyToken) return;

    setWithdrawingRequest(true);
    setRequestFeedback(null);
    try {
      const res = await fetch(apiUrl('/api/auth/profile-change-request/withdraw'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        message?: string;
        profileChangeRequest?: ProfileChangeRequest | null;
      } | null;

      if (!res.ok) {
        setRequestFeedback({
          kind: 'err',
          text: data?.error
            ? translateServerMessage(data.error, lang)
            : t('profile.errWithdrawHttp', { status: res.status }),
        });
        return;
      }

      onSessionUpdated({
        ...session,
        profileChangeRequest:
          data?.profileChangeRequest ??
          (latestRequest
            ? { ...latestRequest, status: 'withdrawn', decidedAt: Date.now() }
            : null),
      });
      setNewUsername(session.username);
      setNewGmail(session.gmail ?? '');
      setRequestFeedback({
        kind: 'ok',
        text: data?.message
          ? translateServerMessage(data.message, lang)
          : t('profile.okWithdrawn'),
      });
    } catch {
      setRequestFeedback({
        kind: 'err',
        text: t('profile.errServerReach'),
      });
    } finally {
      setWithdrawingRequest(false);
    }
  };

  const handleSendPasswordCode = async () => {
    if (sendingPasswordCode || savingPassword) return;
    if (isLocalOnlyToken || !session.gmail) {
      setPasswordFeedback({ kind: 'err', text: t('profile.errOfflinePwd') });
      return;
    }
    setSendingPasswordCode(true);
    setPasswordFeedback(null);
    try {
      const res = await fetch(apiUrl('/api/auth/email/send-code'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: session.gmail }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!res.ok) {
        setPasswordFeedback({
          kind: 'err',
          text: data?.error
            ? translateServerMessage(data.error, lang)
            : t('profile.errSendPwdCode'),
        });
        return;
      }
      setPasswordFeedback({ kind: 'ok', text: t('profile.pwdCodeSent') });
    } catch {
      setPasswordFeedback({ kind: 'err', text: t('profile.errServerReach') });
    } finally {
      setSendingPasswordCode(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPassword) return;
    if (isLocalOnlyToken) {
      setPasswordFeedback({
        kind: 'err',
        text: t('profile.errOfflinePwd'),
      });
      return;
    }

    const emailCode = passwordEmailCode.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^0-9]/g, '');
    if (!currentPassword && !emailCode) {
      setPasswordFeedback({
        kind: 'err',
        text: t('profile.errEnterPwdCode'),
      });
      return;
    }
    if (!currentPassword && emailCode.length !== 6) {
      setPasswordFeedback({
        kind: 'err',
        text: t('profile.errEnterPwdCode'),
      });
      return;
    }
    if (!newPassword || newPassword.length < 8 || newPassword.length > 200) {
      setPasswordFeedback({
        kind: 'err',
        text: t('profile.errNewPwdLength'),
      });
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordFeedback({
        kind: 'err',
        text: t('profile.errSamePwd'),
      });
      return;
    }
    if (confirmNewPassword !== newPassword) {
      setPasswordFeedback({
        kind: 'err',
        text: t('profile.errConfirmPwdMismatch'),
      });
      return;
    }

    setSavingPassword(true);
    setPasswordFeedback(null);
    try {
      const res = await fetch(apiUrl('/api/auth/change-password'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify(currentPassword ? { currentPassword, newPassword } : { emailCode, newPassword }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        message?: string;
      } | null;

      if (!res.ok) {
        setPasswordFeedback({
          kind: 'err',
          text: data?.error
            ? translateServerMessage(data.error, lang)
            : t('profile.errUpdatePwdHttp', { status: res.status }),
        });
        return;
      }

      setCurrentPassword('');
      setPasswordEmailCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordFeedback({
        kind: 'ok',
        text: data?.message
          ? translateServerMessage(data.message, lang)
          : t('profile.okPwdUpdated'),
      });
    } catch {
      setPasswordFeedback({
        kind: 'err',
        text: t('profile.errServerReach'),
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRequestVip = async () => {
    if (requestingVip || isPermanentVip || session.vipRequested) return;
    if (isLocalOnlyToken) {
      setVipFeedback({
        kind: 'err',
        text: t('profile.errOfflineVip'),
      });
      return;
    }

    setRequestingVip(true);
    setVipFeedback(null);
    try {
      const res = await fetch(apiUrl('/api/auth/request-vip'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        isVip?: boolean;
        vipRequested?: boolean;
        vipRequestedAt?: number | null;
        message?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        setVipFeedback({
          kind: 'err',
          text: data?.error
            ? translateServerMessage(data.error, lang)
            : t('profile.errVipHttp', { status: res.status }),
        });
        return;
      }

      const next: AuthSession = {
        ...session,
        isVip: typeof data?.isVip === 'boolean' ? data.isVip : session.isVip,
        vipRequested:
          typeof data?.vipRequested === 'boolean' ? data.vipRequested : true,
        vipRequestedAt:
          data?.vipRequestedAt !== undefined
            ? data.vipRequestedAt
            : session.vipRequestedAt ?? Date.now(),
      };
      onSessionUpdated(next);
      setVipFeedback({
        kind: 'ok',
        text: data?.message
          ? translateServerMessage(data.message, lang)
          : t('profile.requestSentWaiting'),
      });
    } catch {
      setVipFeedback({
        kind: 'err',
        text: t('profile.errServerReach'),
      });
    } finally {
      setRequestingVip(false);
    }
  };

  const formatAccountStatusLabel = (
    status: string | undefined,
    builtinAdmin: boolean
  ): string => {
    if (builtinAdmin || status === 'admin') return t('profile.statusAdmin');
    if (status === 'approved' || !status) return t('profile.statusActive');
    if (status === 'pending' || status === 'pending_approval') {
      return t('profile.statusPending');
    }
    if (status === 'suspended') return t('profile.statusSuspended');
    if (status === 'rejected') return t('profile.statusRejected');
    return status;
  };

  const formatRequestStatus = (status: ProfileChangeRequest['status']): string => {
    if (status === 'pending') return t('profile.reqStatusPending');
    if (status === 'approved') return t('profile.reqStatusApproved');
    if (status === 'rejected') return t('profile.reqStatusRejected');
    return t('profile.reqStatusWithdrawn');
  };

  const avatarInitial = (session.username.trim()[0] || 'U').toUpperCase();
  const displayFullName =
    session.fullName &&
    session.fullName.trim().length > 0 &&
    session.fullName.trim().toLowerCase() !== session.username.trim().toLowerCase()
      ? session.fullName.trim()
      : null;
  const accountStatusLabel = formatAccountStatusLabel(session.status, isBuiltinAdmin);
  const vipBadgeLabel = isPermanentVip
    ? t('profile.vipBadgeActive')
    : vipStatus.trialActive
      ? t('profile.vipBadgeTrial', { days: vipStatus.remainingDays })
      : t('profile.vipBadgeFree');
  const dayUnit =
    vipStatus.remainingDays === 1 ? t('profile.dayOne') : t('profile.dayMany');
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  const handleOpenAdminPanel = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    let popup: Window | null = null;
    try {
      popup = window.open(ADMIN_PANEL_URL, '_blank');
      if (popup) {
        try {
          popup.opener = null;
        } catch {
          // Ignore cross-origin opener restriction
        }
      }
    } catch {
      popup = null;
    }
    if (!popup) {
      window.location.href = ADMIN_PANEL_URL;
    }
  };

  return (
    <div className="h-full w-full max-w-full overflow-hidden flex flex-col bg-[#131922] text-[#E8EAED] profile-theme-normal">
      {/* Pinned Top Header */}
      <header className="pt-safe w-full shrink-0 bg-[#19212C] border-b border-[#2B3644]">
        <div className="w-full max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label={t('profile.back')}
              className="min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              <BackIcon className="w-4 h-4 shrink-0" />
              <span>{t('profile.back')}</span>
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
                {t('profile.title')}
              </h1>
              <p className="text-[11px] text-[#A7B0BC] truncate">
                {t('profile.subtitle')}
              </p>
            </div>
          </div>

          <span
            className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-bold whitespace-nowrap shrink-0 border ${
              vipStatus.effectiveVip
                ? 'bg-[#22C55E] border-[#22C55E] text-white'
                : 'bg-[#1E2733] border-[#2B3644] text-[#E8EAED]'
            }`}
          >
            {vipBadgeLabel}
          </span>
        </div>
      </header>

      {/* Scrollable Profile Content */}
      <main className="flex-1 min-h-0 w-full overflow-y-auto overscroll-y-contain tia-scroll pb-safe">
        <div className="w-full max-w-2xl mx-auto px-4 pt-5 pb-12 space-y-5">
          {/* 1. Account Info Card */}
          <section
            aria-labelledby="profile-account-heading"
            className="rounded-xl bg-[#1E2733] border border-[#2B3644] p-4 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-12 h-12 rounded-full bg-[#2B3644] border border-[#3D4C5E] flex items-center justify-center text-lg font-bold text-white shrink-0 ${
                    vipStatus.effectiveVip ? 'vip-avatar-ring' : ''
                  }`}
                >
                  {avatarInitial}
                </div>
                <div className="min-w-0">
                  <h2
                    id="profile-account-heading"
                    className="text-base font-bold text-white truncate"
                  >
                    {displayFullName || (
                      <span dir="ltr">@{session.username}</span>
                    )}
                  </h2>
                  <div dir="ltr" className="text-xs font-mono text-[#A7B0BC] truncate text-start">
                    @{session.username}
                  </div>
                </div>
              </div>

              <span className="px-2.5 py-1 rounded-md bg-[#131922] border border-[#2B3644] text-[11px] font-semibold text-[#E8EAED] shrink-0">
                {accountStatusLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#2B3644]">
              <div className="rounded-lg bg-[#131922] border border-[#2B3644] px-3 py-2.5 space-y-0.5">
                <div className="text-[11px] text-[#A7B0BC] flex items-center gap-1.5">
                  <AtSign className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('profile.usernameLabel')}</span>
                </div>
                <div dir="ltr" className="text-xs font-mono font-semibold text-white break-all text-start">
                  {session.username}
                </div>
              </div>

              <div className="rounded-lg bg-[#131922] border border-[#2B3644] px-3 py-2.5 space-y-0.5">
                <div className="text-[11px] text-[#A7B0BC] flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('profile.gmailLabel')}</span>
                </div>
                <div className="text-xs font-mono font-semibold text-white break-all text-start">
                  {session.gmail ? <span dir="ltr">{session.gmail}</span> : t('profile.notSet')}
                </div>
              </div>

              {displayFullName && (
                <div className="rounded-lg bg-[#131922] border border-[#2B3644] px-3 py-2.5 space-y-0.5">
                  <div className="text-[11px] text-[#A7B0BC] flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('profile.fullNameLabel')}</span>
                  </div>
                  <div className="text-xs font-semibold text-white break-words">
                    {displayFullName}
                  </div>
                </div>
              )}

              <div className="rounded-lg bg-[#131922] border border-[#2B3644] px-3 py-2.5 space-y-0.5">
                <div className="text-[11px] text-[#A7B0BC] flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('profile.vipStatusLabel')}</span>
                </div>
                <div className="text-xs font-semibold text-white">
                  {isPermanentVip
                    ? t('profile.vipBadgeActive')
                    : vipStatus.trialActive
                      ? t('profile.trialActiveDetail', {
                          days: vipStatus.remainingDays,
                          unit: dayUnit,
                        })
                      : vipStatus.trialExpired
                        ? t('profile.freeTrialExpired')
                        : t('profile.freePlan')}
                </div>
              </div>
            </div>

            {session.expiresAt && (
              <div className="text-[11px] text-[#A7B0BC] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {t('profile.expiresEnd', { date: formatDate(session.expiresAt) })}
                </span>
              </div>
            )}
          </section>

          {/* Admin Panel — admins only */}
          {isBuiltinAdmin && (
            <section
              aria-labelledby="profile-admin-heading"
              className="rounded-xl bg-[#1E2733] border border-[#2B3644] p-4 space-y-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="admin-accent w-9 h-9 rounded-lg bg-[#2B3644] border border-[#3D4C5E] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 text-[#E8EAED]" />
                </div>
                <div className="min-w-0">
                  <h2 id="profile-admin-heading" className="text-sm font-bold text-white">
                    {t('menu.adminTitle')}
                  </h2>
                  <p className="text-xs text-[#A7B0BC]">{t('menu.adminDesc')}</p>
                </div>
              </div>
              <a
                href={ADMIN_PANEL_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleOpenAdminPanel}
                className="admin-accent w-full min-h-[48px] px-4 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-white border border-[#3D4C5E] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                {t('menu.adminOpenBtn')}
                <ExternalLink className="w-4 h-4 shrink-0" />
              </a>
            </section>
          )}

          {/* 2. Buy / Request VIP Section */}
          <section
            aria-labelledby="profile-vip-heading"
            className="rounded-xl bg-[#1E2733] border border-[#2B3644] p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#2B3644] border border-[#3D4C5E] flex items-center justify-center shrink-0">
                  <Crown
                    className={`w-4 h-4 ${
                      vipStatus.effectiveVip ? 'text-[#22C55E]' : 'text-[#E8EAED]'
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <h2 id="profile-vip-heading" className="text-sm font-bold text-white">
                    {isPermanentVip
                      ? t('profile.vipActiveHeading')
                      : t('profile.vipRequestHeading')}
                  </h2>
                  <p className="text-xs text-[#A7B0BC]">
                    {isPermanentVip
                      ? t('profile.vipActiveDesc')
                      : t('profile.vipRequestDesc')}
                  </p>
                </div>
              </div>
            </div>

            {isPermanentVip ? (
              <div className="rounded-lg bg-[#131922] border border-[#22C55E] px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                  <span>{t('profile.vipActiveForUser', { username: session.username })}</span>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#22C55E] text-white text-[10px] font-mono font-bold shrink-0">
                  {t('profile.vipTag')}
                </span>
              </div>
            ) : (
              <div className="space-y-3">
                {vipStatus.trialActive && (
                  <div className="rounded-lg bg-[#131922] border border-[#2B3644] px-3 py-2 flex items-center gap-2 text-xs text-[#E8EAED]">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>
                      {t('profile.trialActiveDetail', {
                        days: vipStatus.remainingDays,
                        unit: dayUnit,
                      })}
                    </span>
                  </div>
                )}
                {session.vipRequested ? (
                  <div className="rounded-lg bg-[#131922] border border-[#22C55E] p-3 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                      <span>{t('profile.requestSentWaiting')}</span>
                    </div>
                    {session.vipRequestedAt && (
                      <p className="text-[11px] font-mono text-[#A7B0BC]">
                        {t('profile.requestedOn', {
                          date: formatDateTime(session.vipRequestedAt),
                        })}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled
                      className="w-full min-h-[44px] px-4 rounded-lg bg-[#1E2733] text-[#A7B0BC] border border-[#2B3644] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-not-allowed"
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                      <span>{t('profile.requestSentWaiting')}</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={requestingVip}
                    onClick={handleRequestVip}
                    className="w-full min-h-[46px] px-4 rounded-lg bg-[#22C55E] hover:opacity-90 disabled:opacity-60 text-white border border-[#22C55E] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-opacity"
                  >
                    <Crown className="w-4 h-4 shrink-0" />
                    <span>
                      {requestingVip ? t('profile.sendingRequest') : t('profile.requestVipBtn')}
                    </span>
                  </button>
                )}

                {vipFeedback && (
                  <div
                    role={vipFeedback.kind === 'err' ? 'alert' : 'status'}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg bg-[#131922] border text-xs ${
                      vipFeedback.kind === 'err'
                        ? 'border-[#EF4444] text-white'
                        : 'border-[#22C55E] text-[#E8EAED]'
                    }`}
                  >
                    {vipFeedback.kind === 'err' ? (
                      <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                    )}
                    <span>{vipFeedback.text}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {!vipStatus.trialUsed && (
                    <button
                      type="button"
                      onClick={onStartTrial}
                      className="min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-white border border-[#3D4C5E] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Clock className="w-4 h-4 shrink-0" />
                      <span>{t('profile.startTrial')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenUpgrade()}
                    className={`min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                      vipStatus.trialUsed ? 'sm:col-span-2' : ''
                    }`}
                  >
                    <Crown className="w-4 h-4 shrink-0" />
                    <span>{t('profile.viewBenefits')}</span>
                  </button>
                </div>

                {/* Telegram direct contact for payment / activation */}
                <div className="pt-2 border-t border-[#2B3644] space-y-2">
                  <div className="text-[11px] text-[#A7B0BC]">
                    {t('profile.telegramPrompt')}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href="https://t.me/Varaleader"
                      target="_blank"
                      rel="noopener noreferrer"
                      dir="ltr"
                      className="min-h-[44px] px-3 rounded-lg bg-[#131922] hover:bg-[#2B3644] border border-[#2B3644] text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">@Varaleader</span>
                      <ExternalLink className="w-3 h-3 text-[#A7B0BC] shrink-0" />
                    </a>
                    <a
                      href="https://t.me/mat4815"
                      target="_blank"
                      rel="noopener noreferrer"
                      dir="ltr"
                      className="min-h-[44px] px-3 rounded-lg bg-[#131922] hover:bg-[#2B3644] border border-[#2B3644] text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">@mat4815</span>
                      <ExternalLink className="w-3 h-3 text-[#A7B0BC] shrink-0" />
                    </a>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 3. Edit Account Section (Admin-approved change request + Password change) */}
          <section
            aria-labelledby="profile-edit-heading"
            className="rounded-xl bg-[#1E2733] border border-[#2B3644] p-4 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#E8EAED] shrink-0" />
                <h2 id="profile-edit-heading" className="text-sm font-bold text-white">
                  {t('profile.editAccountTitle')}
                </h2>
              </div>
              {isBuiltinAdmin && (
                <span className="px-2 py-0.5 rounded bg-[#131922] border border-[#2B3644] text-[10px] font-mono font-bold text-[#E8EAED]">
                  {t('profile.adminTag')}
                </span>
              )}
            </div>

            {isLocalOnlyToken ? (
              <div className="rounded-lg bg-[#131922] border border-[#2B3644] p-3.5 text-xs text-[#A7B0BC] leading-relaxed">
                {t('profile.localOnlyNote')}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Latest Change Request Status Card */}
                {latestRequest && (
                  <div
                    aria-live="polite"
                    className={`rounded-lg bg-[#131922] border p-3 space-y-2 ${
                      latestRequest.status === 'approved'
                        ? 'border-[#22C55E]'
                        : latestRequest.status === 'rejected'
                          ? 'border-[#EF4444]'
                          : 'border-[#3D4C5E]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        {t('profile.latestRequestTitle')}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                          latestRequest.status === 'approved'
                            ? 'bg-[#22C55E] text-white'
                            : latestRequest.status === 'rejected'
                              ? 'bg-[#EF4444] text-white'
                              : 'bg-[#2B3644] text-[#E8EAED] border border-[#3D4C5E]'
                        }`}
                      >
                        {formatRequestStatus(latestRequest.status)}
                      </span>
                    </div>

                    <div className="space-y-1 text-xs font-mono">
                      {latestRequest.requestedUsername && (
                        <div className="text-[#E8EAED] break-all flex flex-wrap items-center gap-1.5">
                          <span>{t('profile.reqUsernamePrefix')}</span>
                          <span dir="ltr">
                            @{latestRequest.currentUsername} &rarr;{' '}
                            <span className="font-bold text-white">
                              @{latestRequest.requestedUsername}
                            </span>
                          </span>
                        </div>
                      )}
                      {latestRequest.requestedGmail && (
                        <div className="text-[#E8EAED] break-all flex flex-wrap items-center gap-1.5">
                          <span>{t('profile.reqGmailPrefix')}</span>
                          <span dir="ltr">
                            {latestRequest.currentGmail || t('profile.none')} &rarr;{' '}
                            <span className="font-bold text-white">
                              {latestRequest.requestedGmail}
                            </span>
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="text-[11px] text-[#A7B0BC] space-y-0.5">
                      <div>
                        {t('profile.submittedAt', {
                          date: formatDateTime(latestRequest.createdAt),
                        })}
                      </div>
                      {latestRequest.decidedAt && (
                        <div>
                          {latestRequest.status === 'withdrawn'
                            ? t('profile.withdrawnAt', {
                                date: formatDateTime(latestRequest.decidedAt),
                              })
                            : t('profile.decidedAt', {
                                date: formatDateTime(latestRequest.decidedAt),
                              })}
                        </div>
                      )}
                      {latestRequest.rejectionReason && (
                        <div className="text-[#EF4444]">
                          {t('profile.reasonPrefix', {
                            reason: latestRequest.rejectionReason,
                          })}
                        </div>
                      )}
                    </div>

                    {hasPendingRequest && (
                      <button
                        type="button"
                        disabled={withdrawingRequest}
                        onClick={handleWithdrawRequest}
                        className="w-full min-h-[44px] px-3 rounded-lg bg-[#2B3644] hover:bg-[#364455] disabled:opacity-60 text-[#E8EAED] border border-[#3D4C5E] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <XCircle className="w-4 h-4 shrink-0" />
                        <span>
                          {withdrawingRequest
                            ? t('profile.withdrawing')
                            : t('profile.withdrawBtn')}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {/* Request Username / Gmail Change */}
                <form
                  onSubmit={handleSubmitChangeRequest}
                  noValidate
                  className="rounded-lg bg-[#131922] border border-[#2B3644] p-3 space-y-3"
                >
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-white">
                      {t('profile.requestChangeTitle')}
                    </div>
                    <p className="text-[11px] text-[#A7B0BC] leading-snug">
                      {t('profile.requestChangeNote')}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <label
                        htmlFor="profile-username-input"
                        className="block text-[11px] font-medium text-[#E8EAED]"
                      >
                        {t('profile.newUsernameLabel')}
                      </label>
                      <input
                        id="profile-username-input"
                        type="text"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={newUsername}
                        onChange={(e) => {
                          setNewUsername(e.target.value);
                          if (requestFeedback) setRequestFeedback(null);
                        }}
                        placeholder={t('profile.newUsernamePlaceholder')}
                        disabled={submittingRequest || hasPendingRequest}
                        className="w-full min-h-[44px] px-3 rounded-lg bg-[#1E2733] border border-[#2B3644] focus:border-[#E8EAED] focus:outline-none disabled:opacity-60 text-sm font-mono text-white placeholder:text-[#A7B0BC] text-start"
                      />
                      <p className="text-[11px] text-[#A7B0BC]">
                        {t('profile.newUsernameHint')}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="profile-gmail-input"
                        className="block text-[11px] font-medium text-[#E8EAED]"
                      >
                        {t('profile.newGmailLabel')}
                      </label>
                      <input
                        id="profile-gmail-input"
                        type="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={newGmail}
                        onChange={(e) => {
                          setNewGmail(e.target.value);
                          if (requestFeedback) setRequestFeedback(null);
                        }}
                        placeholder={t('profile.newGmailPlaceholder')}
                        disabled={submittingRequest || hasPendingRequest}
                        className="w-full min-h-[44px] px-3 rounded-lg bg-[#1E2733] border border-[#2B3644] focus:border-[#E8EAED] focus:outline-none disabled:opacity-60 text-sm font-mono text-white placeholder:text-[#A7B0BC] text-start"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submittingRequest || hasPendingRequest}
                    className="w-full min-h-[44px] px-4 rounded-lg bg-[#2B3644] hover:bg-[#364455] disabled:opacity-60 text-white border border-[#3D4C5E] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {hasPendingRequest
                        ? t('profile.pendingWaitingBtn')
                        : submittingRequest
                          ? t('profile.submittingRequestBtn')
                          : t('profile.submitChangeRequestBtn')}
                    </span>
                  </button>

                  {requestFeedback && (
                    <div
                      role={requestFeedback.kind === 'err' ? 'alert' : 'status'}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg bg-[#19212C] border text-xs ${
                        requestFeedback.kind === 'err'
                          ? 'border-[#EF4444] text-white'
                          : 'border-[#22C55E] text-[#E8EAED]'
                      }`}
                    >
                      {requestFeedback.kind === 'err' ? (
                        <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                      )}
                      <span>{requestFeedback.text}</span>
                    </div>
                  )}
                </form>

                {/* Change Password */}
                <form
                  onSubmit={handlePasswordSubmit}
                  noValidate
                  className="rounded-lg bg-[#131922] border border-[#2B3644] p-3 space-y-2.5"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <KeyRound className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('profile.changePasswordTitle')}</span>
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="profile-current-password"
                      className="block text-[11px] font-semibold text-[#A7B0BC]"
                    >
                      {t('profile.currentPasswordPlaceholder')}
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id="profile-current-password"
                        type={showCurrentPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => {
                          setCurrentPassword(e.target.value);
                          if (passwordFeedback) setPasswordFeedback(null);
                        }}
                        placeholder={t('profile.currentPasswordPlaceholder')}
                        disabled={savingPassword}
                        className="w-full min-h-[44px] ps-3 pe-11 rounded-lg bg-[#1E2733] border border-[#2B3644] focus:border-[#E8EAED] focus:outline-none text-sm text-white placeholder:text-[#A7B0BC] text-start"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPassword((prev) => !prev)}
                        aria-label={
                          showCurrentPassword
                            ? t('profile.hideCurrentPwd')
                            : t('profile.showCurrentPwd')
                        }
                        className="absolute end-1 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-[#A7B0BC] hover:text-white cursor-pointer"
                      >
                        {showCurrentPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    {!isBuiltinAdmin && session.gmail && (
                      <div className="space-y-2 rounded-lg border border-[#2B3644] bg-[#19212C] p-2.5">
                        <p className="text-[11px] leading-5 text-[#A7B0BC]">
                          {t('profile.pwdEmailCodeHint')}
                        </p>
                        <button
                          type="button"
                          onClick={handleSendPasswordCode}
                          disabled={sendingPasswordCode || savingPassword}
                          className="w-full min-h-[44px] px-4 rounded-lg bg-[#2B3644] hover:bg-[#364455] disabled:opacity-60 text-white border border-[#3D4C5E] text-xs font-semibold cursor-pointer"
                        >
                          {sendingPasswordCode
                            ? t('profile.sendingPwdCode')
                            : t('profile.sendPwdCodeBtn')}
                        </button>
                        <label
                          htmlFor="profile-password-email-code"
                          className="block text-[11px] font-semibold text-[#A7B0BC]"
                        >
                          {t('profile.pwdCodeLabel')}
                        </label>
                        <input
                          id="profile-password-email-code"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          value={passwordEmailCode}
                          onChange={(e) => {
                            setPasswordEmailCode(e.target.value);
                            if (passwordFeedback) setPasswordFeedback(null);
                          }}
                          placeholder={t('profile.pwdCodePlaceholder')}
                          disabled={savingPassword}
                          className="w-full min-h-[44px] px-3 rounded-lg bg-[#1E2733] border border-[#2B3644] focus:border-[#E8EAED] focus:outline-none text-sm text-white placeholder:text-[#A7B0BC] text-start"
                        />
                      </div>
                    )}

                    <label
                      htmlFor="profile-new-password"
                      className="block text-[11px] font-semibold text-[#A7B0BC] pt-1"
                    >
                      {t('profile.newPasswordLabel')}
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id="profile-new-password"
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => {
                          setNewPassword(e.target.value);
                          if (passwordFeedback) setPasswordFeedback(null);
                        }}
                        placeholder={t('profile.newPasswordPlaceholder')}
                        disabled={savingPassword}
                        className="w-full min-h-[44px] ps-3 pe-11 rounded-lg bg-[#1E2733] border border-[#2B3644] focus:border-[#E8EAED] focus:outline-none text-sm text-white placeholder:text-[#A7B0BC] text-start"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={
                          showNewPassword ? t('profile.hideNewPwd') : t('profile.showNewPwd')
                        }
                        className="absolute end-1 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-[#A7B0BC] hover:text-white cursor-pointer"
                      >
                        {showNewPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>

                    <label
                      htmlFor="profile-confirm-new-password"
                      className="block text-[11px] font-semibold text-[#A7B0BC] pt-1"
                    >
                      {t('profile.confirmNewPasswordLabel')}
                    </label>
                    <div className="relative flex items-center">
                      <input
                        id="profile-confirm-new-password"
                        type={showConfirmNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmNewPassword}
                        onChange={(e) => {
                          setConfirmNewPassword(e.target.value);
                          if (passwordFeedback) setPasswordFeedback(null);
                        }}
                        placeholder={t('profile.confirmNewPasswordPlaceholder')}
                        disabled={savingPassword}
                        className="w-full min-h-[44px] ps-3 pe-11 rounded-lg bg-[#1E2733] border border-[#2B3644] focus:border-[#E8EAED] focus:outline-none text-sm text-white placeholder:text-[#A7B0BC] text-start"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmNewPassword((prev) => !prev)}
                        aria-label={
                          showConfirmNewPassword
                            ? t('profile.hideConfirmPwd')
                            : t('profile.showConfirmPwd')
                        }
                        className="absolute end-1 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-[#A7B0BC] hover:text-white cursor-pointer"
                      >
                        {showConfirmNewPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="w-full min-h-[44px] px-4 rounded-lg bg-[#2B3644] hover:bg-[#364455] disabled:opacity-60 text-white border border-[#3D4C5E] text-xs font-semibold cursor-pointer"
                  >
                    {savingPassword
                      ? t('profile.updatingPassword')
                      : t('profile.updatePasswordBtn')}
                  </button>

                  {passwordFeedback && (
                    <div
                      role={passwordFeedback.kind === 'err' ? 'alert' : 'status'}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg bg-[#19212C] border text-xs ${
                        passwordFeedback.kind === 'err'
                          ? 'border-[#EF4444] text-white'
                          : 'border-[#22C55E] text-[#E8EAED]'
                      }`}
                    >
                      {passwordFeedback.kind === 'err' ? (
                        <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                      )}
                      <span>{passwordFeedback.text}</span>
                    </div>
                  )}
                </form>
              </div>
            )}
          </section>

          {/* 4. Language Preference Switcher */}
          <section
            aria-labelledby="profile-language-heading"
            className="rounded-xl bg-[#1E2733] border border-[#2B3644] p-4 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#2B3644] border border-[#3D4C5E] flex items-center justify-center shrink-0">
                <Globe className="w-4 h-4 text-[#E8EAED]" />
              </div>
              <div className="min-w-0">
                <h2 id="profile-language-heading" className="text-sm font-bold text-white">
                  {t('profile.languageTitle')}
                </h2>
                <p className="text-[11px] text-[#A7B0BC] leading-snug mt-0.5">
                  {t('profile.languageHint')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={lang === 'en'}
                onClick={() => setLang('en')}
                className={`min-h-[44px] px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  lang === 'en'
                    ? 'bg-[#2B3644] border-[#E8EAED] text-white'
                    : 'bg-[#131922] border-[#2B3644] text-[#A7B0BC] hover:text-white hover:border-[#3D4C5E]'
                }`}
              >
                <span>English</span>
              </button>
              <button
                type="button"
                aria-pressed={lang === 'fa'}
                onClick={() => setLang('fa')}
                className={`min-h-[44px] px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  lang === 'fa'
                    ? 'bg-[#2B3644] border-[#E8EAED] text-white'
                    : 'bg-[#131922] border-[#2B3644] text-[#A7B0BC] hover:text-white hover:border-[#3D4C5E]'
                }`}
              >
                <span>فارسی</span>
              </button>
            </div>
          </section>

          {/* 4b. App theme dark/light switch */}
          <section
            aria-labelledby="profile-theme-heading"
            className="rounded-xl bg-[#1E2733] border border-[#2B3644] p-4 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#2B3644] border border-[#3D4C5E] flex items-center justify-center shrink-0">
                {appTheme === 'dark' ? (
                  <Moon className="w-4 h-4 text-[#E8EAED]" />
                ) : (
                  <Sun className="w-4 h-4 text-[#E8EAED]" />
                )}
              </div>
              <div className="min-w-0">
                <h2 id="profile-theme-heading" className="text-sm font-bold text-white">
                  {t('profile.themeTitle')}
                </h2>
                <p className="text-[11px] text-[#A7B0BC] leading-snug mt-0.5">
                  {t('profile.themeHint')}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('profile.themeTitle')}>
              <button
                type="button"
                aria-pressed={appTheme === 'dark'}
                onClick={() => onChangeAppTheme('dark')}
                className={`min-h-[44px] px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  appTheme === 'dark'
                    ? 'bg-[#2B3644] border-[#E8EAED] text-white'
                    : 'bg-[#131922] border-[#2B3644] text-[#A7B0BC] hover:text-white hover:border-[#3D4C5E]'
                }`}
              >
                <Moon className="w-4 h-4 shrink-0" />
                <span>{t('profile.themeDark')}</span>
              </button>
              <button
                type="button"
                aria-pressed={appTheme === 'light'}
                onClick={() => onChangeAppTheme('light')}
                className={`min-h-[44px] px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  appTheme === 'light'
                    ? 'bg-[#2B3644] border-[#E8EAED] text-white'
                    : 'bg-[#131922] border-[#2B3644] text-[#A7B0BC] hover:text-white hover:border-[#3D4C5E]'
                }`}
              >
                <Sun className="w-4 h-4 shrink-0" />
                <span>{t('profile.themeLight')}</span>
              </button>
            </div>
          </section>

          {/* 5. Contact us */}
          <section
            aria-labelledby="profile-contact-heading"
            className="rounded-xl bg-[#1E2733] border border-[#2B3644] p-4 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#2B3644] border border-[#3D4C5E] flex items-center justify-center shrink-0">
                <MessageCircle className="w-4 h-4 text-[#E8EAED]" />
              </div>
              <div className="min-w-0">
                <h2 id="profile-contact-heading" className="text-sm font-bold text-white">
                  {t('menu.contactTitle')}
                </h2>
                <p className="text-[11px] text-[#A7B0BC] leading-snug mt-0.5">
                  {t('menu.contactSubtitle')}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[
                { handle: '@Varaleader', url: 'https://t.me/Varaleader', line: 't.me/Varaleader' },
                { handle: '@mat4815', url: 'https://t.me/mat4815', line: 't.me/mat4815' },
              ].map((c) => (
                <a
                  key={c.handle}
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[56px] p-3 rounded-lg bg-[#131922] hover:bg-[#2B3644] border border-[#2B3644] flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#2B3644] border border-[#3D4C5E] flex items-center justify-center text-[#E8EAED] shrink-0">
                      <Send className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div dir="ltr" className="text-sm font-mono font-bold text-white truncate text-start">
                        {c.handle}
                      </div>
                      <div className="text-[11px] text-[#A7B0BC] truncate">
                        {t('menu.telegramLine', { handle: c.line })}
                      </div>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[#A7B0BC] shrink-0" />
                </a>
              ))}
            </div>
          </section>

          {/* 6. Session / Logout */}
          <section className="rounded-xl bg-[#1E2733] border border-[#2B3644] p-4 space-y-2.5">
            <div className="text-xs font-semibold text-[#A7B0BC]">
              {t('profile.sessionTitle')}
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="w-full min-h-[46px] px-4 rounded-lg bg-[#2B3644] hover:bg-[#364455] text-[#E8EAED] border border-[#3D4C5E] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>{t('profile.logout')}</span>
            </button>
          </section>
        </div>
      </main>
    </div>
  );
};
