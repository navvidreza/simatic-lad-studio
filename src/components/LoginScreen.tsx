import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  AtSign,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  User,
  UserPlus,
} from 'lucide-react';
import { AuthSession, PendingSignupRecord } from '../types/plc';
import { API_CONFIGURED, apiUrl } from '../config';
import {
  clearPendingSignup,
  loadPendingSignup,
  registerLocalAccount,
  verifyLocalAccountLogin,
} from '../engine/projectStorage';
import { verifyBuiltinAccountLogin } from '../engine/offlineAuth';
import { AuthBackdrop } from './AuthBackdrop';
import { useI18n } from '../i18n/LanguageContext';
import { translateServerMessage } from '../i18n/translations';

export type { AuthSession };

interface LoginScreenProps {
  onLoginSuccess: (session: AuthSession, rememberMe?: boolean) => void;
}

type AuthMode = 'signin' | 'signup';

const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const { lang, isRtl, t } = useI18n();
  const [mode, setMode] = useState<AuthMode>('signin');

  // Sign In state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [isSubmittingForgot, setIsSubmittingForgot] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sign Up state
  const [fullName, setFullName] = useState('');
  const [signupUsername, setSignupUsername] = useState('');
  const [gmail, setGmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [signupError, setSignupError] = useState<string | null>(null);
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [pendingSignup, setPendingSignup] = useState<PendingSignupRecord | null>(() => {
    const saved = loadPendingSignup();
    if (API_CONFIGURED && saved?.status === 'pending_verification') {
      clearPendingSignup();
      return null;
    }
    return saved;
  });
  const [verificationCode, setVerificationCode] = useState('');
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);

  const handleModeSwitch = (nextMode: AuthMode, prefillGmail?: string) => {
    setMode(nextMode);
    if (prefillGmail) {
      setUsername(prefillGmail);
    }
    setError(null);
    setSignupError(null);
    setVerifyNotice(null);
    setShowForgotHelp(false);
    setForgotError(null);
    setForgotSuccess(null);
  };

  const handleForgotPasswordSubmit = async () => {
    if (isSubmittingForgot) return;
    const trimmed = forgotIdentifier.trim();
    if (!trimmed) {
      setForgotError(t('auth.forgotEmpty'));
      setForgotSuccess(null);
      return;
    }
    if (trimmed.length > 200) {
      setForgotError(t('auth.forgotTooLong'));
      setForgotSuccess(null);
      return;
    }

    setIsSubmittingForgot(true);
    setForgotError(null);
    setForgotSuccess(null);
    try {
      const res = await fetch(apiUrl('/api/auth/password-reset-request'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: trimmed }),
      });
      if (res.ok) {
        setForgotSuccess(t('auth.forgotSuccess'));
        setForgotIdentifier('');
        return;
      }
      if (res.status === 400) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setForgotError(
          data?.error ? translateServerMessage(data.error, lang) : t('auth.forgotInvalid')
        );
        return;
      }
      setForgotError(t('auth.forgotServerFail'));
    } catch {
      setForgotError(t('auth.forgotNetworkFail'));
    } finally {
      setIsSubmittingForgot(false);
    }
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError(t('auth.wrongCreds'));
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUser, password }),
      });

      const data = (await res.json().catch(() => null)) as
        | {
            token?: string;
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
            error?: string;
            errorCode?: string;
          }
        | null;

      if (res.ok && data?.token && data?.username) {
        const canonicalKey = data.username.trim().toLowerCase();
        clearPendingSignup();
        setPendingSignup(null);
        onLoginSuccess(
          {
            username: data.username,
            accountKey: canonicalKey,
            token: data.token,
            isVip: Boolean(data.isVip),
            fullName: typeof data.fullName === 'string' ? data.fullName : undefined,
            gmail: data.gmail !== undefined ? data.gmail : undefined,
            vipRequested:
              typeof data.vipRequested === 'boolean' ? data.vipRequested : undefined,
            vipRequestedAt:
              data.vipRequestedAt !== undefined ? data.vipRequestedAt : undefined,
            status: typeof data.status === 'string' ? data.status : undefined,
            expiresAt: data.expiresAt !== undefined ? data.expiresAt : undefined,
            isBuiltinAdmin:
              typeof data.isBuiltinAdmin === 'boolean' ? data.isBuiltinAdmin : undefined,
            profileChangeRequest:
              data.profileChangeRequest !== undefined ? data.profileChangeRequest : undefined,
          },
          rememberMe
        );
        return;
      }

      if (data?.errorCode === 'pending_approval') {
        setError(t('auth.errPendingApproval'));
        setPassword('');
        return;
      }
      if (data?.errorCode === 'rejected') {
        setError(t('auth.errRejected'));
        setPassword('');
        return;
      }
      if (data?.errorCode === 'suspended') {
        setError(t('auth.errSuspended'));
        setPassword('');
        return;
      }
      if (data?.errorCode === 'expired') {
        setError(t('auth.errExpired'));
        setPassword('');
        return;
      }

      // Offline fallback (APK / no server): built-in operator accounts
      // navid / matin, verified locally against the scrypt hashes in
      // offlineAuth.ts. Only runs when the server did not accept the
      // login; a wrong password still fails the offline check.
      const builtinMatch = await verifyBuiltinAccountLogin(trimmedUser, password);
      if (builtinMatch) {
        const canonicalKey = builtinMatch.username.trim().toLowerCase();
        clearPendingSignup();
        setPendingSignup(null);
        onLoginSuccess(
          {
            username: builtinMatch.username,
            accountKey: canonicalKey,
            token: `offline_${builtinMatch.username}`,
            isVip: Boolean(builtinMatch.isVip),
            fullName: builtinMatch.username,
            gmail: null,
            vipRequested: false,
            vipRequestedAt: null,
            status: 'admin',
            expiresAt: null,
            isBuiltinAdmin: true,
          },
          rememberMe
        );
        return;
      }

      // Local accounts are only a fallback when no API is configured
      // (local dev / same-origin build without the free API). When the
      // free API is configured, the server is authoritative: a local
      // sign-up that was never approved must NOT log in.
      if (!API_CONFIGURED) {
        const localMatch = verifyLocalAccountLogin(trimmedUser, password);
        if (localMatch) {
          const canonicalKey = localMatch.gmail.trim().toLowerCase();
          clearPendingSignup();
          setPendingSignup(null);
          onLoginSuccess(
            {
              username: localMatch.fullName || localMatch.gmail,
              accountKey: canonicalKey,
              token: `local_${localMatch.id}`,
              isVip: Boolean(localMatch.isVip),
              fullName: localMatch.fullName,
              gmail: localMatch.gmail,
              vipRequested: Boolean(localMatch.isVip),
              status: localMatch.status,
              isBuiltinAdmin: false,
            },
            rememberMe
          );
          return;
        }
      }

      setError(
        data?.error ? translateServerMessage(data.error, lang) : t('auth.wrongCreds')
      );
      setPassword('');
    } catch {
      // Offline fallback (APK / no server): built-in operator accounts.
      const builtinMatch = await verifyBuiltinAccountLogin(trimmedUser, password);
      if (builtinMatch) {
        const canonicalKey = builtinMatch.username.trim().toLowerCase();
        clearPendingSignup();
        setPendingSignup(null);
        onLoginSuccess(
          {
            username: builtinMatch.username,
            accountKey: canonicalKey,
            token: `offline_${builtinMatch.username}`,
            isVip: Boolean(builtinMatch.isVip),
            fullName: builtinMatch.username,
            gmail: null,
            vipRequested: false,
            vipRequestedAt: null,
            status: 'admin',
            expiresAt: null,
            isBuiltinAdmin: true,
          },
          rememberMe
        );
        return;
      }
      if (!API_CONFIGURED) {
        const localMatch = verifyLocalAccountLogin(trimmedUser, password);
        if (localMatch) {
          const canonicalKey = localMatch.gmail.trim().toLowerCase();
          clearPendingSignup();
          setPendingSignup(null);
          onLoginSuccess(
            {
              username: localMatch.fullName || localMatch.gmail,
              accountKey: canonicalKey,
              token: `local_${localMatch.id}`,
              isVip: Boolean(localMatch.isVip),
              fullName: localMatch.fullName,
              gmail: localMatch.gmail,
              vipRequested: Boolean(localMatch.isVip),
              status: localMatch.status,
              isBuiltinAdmin: false,
            },
            rememberMe
          );
          return;
        }
      }
      setError(t('auth.errSignInGeneric'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSigningUp) return;

    const trimmedName = fullName.trim();
    const trimmedUsername = signupUsername.trim().toLowerCase();
    const trimmedGmail = gmail.trim().toLowerCase();

    if (!trimmedName || trimmedName.length > 100) {
      setSignupError(t('auth.errFullName'));
      return;
    }
    if (!/^[a-z0-9_]{3,20}$/.test(trimmedUsername)) {
      setSignupError(t('auth.errUsernameFormat'));
      return;
    }
    if (!trimmedGmail || !GMAIL_REGEX.test(trimmedGmail)) {
      setSignupError(t('auth.errGmailFormat'));
      return;
    }
    if (!signupPassword || signupPassword.length < 6 || signupPassword.length > 200) {
      setSignupError(t('auth.errPasswordLength'));
      return;
    }

    setSignupError(null);
    setVerifyNotice(null);

    // Live API configured: POST registration directly to the server as `pending`
    // and surface the real HTTP status/error instead of silently saving locally.
    if (API_CONFIGURED) {
      setIsSigningUp(true);
      try {
        const res = await fetch(apiUrl('/api/auth/signup'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: trimmedName,
            username: trimmedUsername,
            gmail: trimmedGmail,
            password: signupPassword,
            isVip: false,
          }),
        });
        const rawText = await res.text();
        let data: { error?: string; message?: string; status?: string } | null = null;
        try {
          data = rawText
            ? (JSON.parse(rawText) as { error?: string; message?: string; status?: string })
            : null;
        } catch {
          data = null;
        }
        if (!res.ok) {
          const rawDetail = data?.error || data?.message || rawText.slice(0, 140).trim();
          const detail = rawDetail ? translateServerMessage(rawDetail, lang) : '';
          setSignupError(
            detail
              ? `${detail} (HTTP ${res.status})`
              : t('auth.errSignupHttp', { status: res.status })
          );
          return;
        }
        setPendingSignup({
          fullName: trimmedName,
          gmail: trimmedGmail,
          isVip: false,
          status: 'pending_approval',
          createdAt: Date.now(),
        });
        setVerificationCode('');
        return;
      } catch (err) {
        const detail =
          err instanceof Error && err.message ? err.message : t('auth.networkOrCors');
        setSignupError(t('auth.errSignupReach', { detail }));
        return;
      } finally {
        setIsSigningUp(false);
      }
    }

    const created = registerLocalAccount({
      fullName: trimmedName,
      gmail: trimmedGmail,
      password: signupPassword,
      isVip: false,
    });
    setPendingSignup({
      fullName: created.fullName,
      gmail: created.gmail,
      isVip: false,
      status: 'pending_verification',
      createdAt: created.createdAt,
    });
    setVerificationCode('');
  };

  const handleVerifyCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = verificationCode.trim();
    if (!code) {
      setVerifyNotice(t('auth.verifyEnterPrompt'));
      return;
    }
    setVerifyNotice(t('auth.verifyLocalNotice'));
  };

  const handleEditSignUp = () => {
    clearPendingSignup();
    setPendingSignup(null);
    setVerificationCode('');
    setVerifyNotice(null);
    setSignupError(null);
  };

  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  return (
    <div className="relative min-h-[100dvh] w-full max-w-full overflow-x-hidden overflow-y-auto bg-[#1F2328] text-[#E8EAED] flex flex-col items-center justify-center px-4 py-8">
      <AuthBackdrop />

      {/* Centred Frosted Glassmorphism Auth Card */}
      <div className="relative z-10 w-full max-w-[390px] rounded-3xl bg-[#2A2E33]/80 backdrop-blur-xl border border-[#4A5058] shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden">
        {/* Subtle Brand Strip + Sign In / Sign Up Switcher */}
        <div className="px-6 pt-5 pb-1 space-y-3.5">
          <div
            dir="ltr"
            className="flex items-center justify-center gap-2 text-xs font-medium text-[#E8EAED] tracking-wide"
          >
            <Cpu className="w-4 h-4 text-[#E8EAED] shrink-0" />
            <span className="truncate">SIMATIC LAD Studio Mobile</span>
          </div>

          <div
            role="tablist"
            aria-label={t('auth.modeAria')}
            className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#1F2328]/80 border border-[#3A3F45]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => handleModeSwitch('signin')}
              className={`min-h-[44px] rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'signin'
                  ? 'bg-[#3A3F45] text-white border border-[#4A5058] shadow-sm'
                  : 'text-[#9AA0A6] hover:text-[#E8EAED] border border-transparent'
              }`}
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span>{t('auth.signIn')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => handleModeSwitch('signup')}
              className={`min-h-[44px] rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-[#3A3F45] text-white border border-[#4A5058] shadow-sm'
                  : 'text-[#9AA0A6] hover:text-[#E8EAED] border border-transparent'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>{t('auth.signUp')}</span>
            </button>
          </div>
        </div>

        {mode === 'signin' ? (
          /* Glassmorphism Login Form */
          <form onSubmit={handleSignInSubmit} className="px-6 pt-4 pb-6 space-y-4" noValidate>
            <h1 className="text-3xl font-bold tracking-tight text-white text-center pb-1">
              {t('auth.loginHeading')}
            </h1>

            <div className="space-y-3">
              <div>
                <label htmlFor="login-username" className="sr-only">
                  {t('auth.usernameLabel')}
                </label>
                <div className="relative flex items-center">
                  <input
                    id="login-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={t('auth.usernameOrGmailPlaceholder')}
                    disabled={isSubmitting}
                    className="w-full min-h-[48px] ps-11 pe-4 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] transition-colors text-start"
                  />
                  <User className="w-4 h-4 text-[#E8EAED] absolute start-4 pointer-events-none" />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="sr-only">
                  {t('auth.passwordLabel')}
                </label>
                <div className="relative flex items-center">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={t('auth.passwordPlaceholder')}
                    disabled={isSubmitting}
                    className="w-full min-h-[48px] ps-11 pe-12 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] transition-colors text-start"
                  />
                  <Lock className="w-4 h-4 text-[#E8EAED] absolute start-4 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                    className="absolute end-1.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#9AA0A6] hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Remember me & Forgot password? on one row */}
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="login-remember-me"
                className="min-h-[44px] flex items-center gap-2 text-[#E8EAED] cursor-pointer select-none whitespace-nowrap"
              >
                <input
                  id="login-remember-me"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-[#4A5058] bg-[#1F2328] accent-[#E8EAED] cursor-pointer"
                />
                <span>{t('auth.rememberMe')}</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  setShowForgotHelp((prev) => !prev);
                  setForgotError(null);
                  setForgotSuccess(null);
                }}
                className="min-h-[44px] flex items-center text-[#E8EAED] hover:text-white hover:underline underline-offset-2 font-medium cursor-pointer whitespace-nowrap"
              >
                {t('auth.forgotPassword')}
              </button>
            </div>

            {showForgotHelp && (
              <div className="rounded-2xl bg-[#1F2328]/85 border border-[#3A3F45] p-3.5 space-y-2.5 text-xs text-[#E8EAED]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">{t('auth.requestResetTitle')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowForgotHelp(false);
                      setForgotError(null);
                      setForgotSuccess(null);
                    }}
                    className="text-[11px] text-[#9AA0A6] hover:text-white underline underline-offset-2 cursor-pointer"
                  >
                    {t('auth.backToLogin')}
                  </button>
                </div>
                <p className="text-[11px] text-[#9AA0A6] leading-snug">
                  {t('auth.forgotHint')}
                </p>
                <div className="relative flex items-center">
                  <label htmlFor="forgot-identifier" className="sr-only">
                    {t('auth.forgotInputLabel')}
                  </label>
                  <input
                    id="forgot-identifier"
                    type="text"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={forgotIdentifier}
                    onChange={(e) => {
                      setForgotIdentifier(e.target.value);
                      if (forgotError) setForgotError(null);
                      if (forgotSuccess) setForgotSuccess(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        void handleForgotPasswordSubmit();
                      }
                    }}
                    placeholder={t('auth.usernameOrGmailPlaceholder')}
                    disabled={isSubmittingForgot}
                    className="w-full min-h-[44px] ps-10 pe-3.5 rounded-full bg-[#1F2328] border border-[#4A5058] focus:border-[#E8EAED] focus:outline-none text-xs text-white placeholder:text-[#9AA0A6] transition-colors text-start"
                  />
                  <KeyRound className="w-3.5 h-3.5 text-[#E8EAED] absolute start-3.5 pointer-events-none" />
                </div>
                {forgotError && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#2A2E33] border border-[#EF4444]/60 text-[11px] font-medium text-white"
                  >
                    <AlertCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                    <span>{forgotError}</span>
                  </div>
                )}
                {forgotSuccess && (
                  <div
                    role="status"
                    className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#2A2E33] border border-[#22C55E]/60 text-[11px] font-medium text-white"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                    <span>{forgotSuccess}</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void handleForgotPasswordSubmit()}
                  disabled={isSubmittingForgot}
                  className="w-full min-h-[44px] px-4 rounded-full bg-[#3A3F45] hover:bg-[#464C54] disabled:opacity-60 text-white border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>
                    {isSubmittingForgot ? t('auth.sendingRequest') : t('auth.sendRequestToAdmin')}
                  </span>
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-[#1F2328]/90 border border-[#4A5058] text-xs font-medium text-white"
              >
                <AlertCircle className="w-4 h-4 text-[#E8EAED] shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[48px] px-6 rounded-full bg-[#3A3F45] hover:bg-[#464C54] disabled:opacity-60 text-white border border-[#4A5058] text-sm font-bold shadow-lg shadow-black/25 flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
            >
              <span>{isSubmitting ? t('auth.signingIn') : t('auth.loginBtn')}</span>
            </button>

            <p className="text-center text-xs text-[#9AA0A6] pt-1">
              {t('auth.noAccount')}{' '}
              <button
                type="button"
                onClick={() => handleModeSwitch('signup')}
                className="font-bold text-white hover:text-[#E8EAED] underline underline-offset-2 cursor-pointer"
              >
                {t('auth.registerLink')}
              </button>
            </p>
          </form>
        ) : pendingSignup ? (
          pendingSignup.status === 'pending_approval' ? (
            /* Waiting for Navid's approval (free API sign-up) */
            <div className="px-6 pt-4 pb-6 space-y-4">
              <h1 className="text-2xl font-bold tracking-tight text-white text-center">
                {t('auth.waitingTitle')}
              </h1>
              <div className="rounded-2xl bg-[#1F2328]/80 border border-[#3A3F45] p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <CheckCircle2 className="w-4 h-4 text-[#E8EAED] shrink-0" />
                  <span>{t('auth.registrationReceived')}</span>
                </div>
                <p className="text-xs text-[#E8EAED] leading-relaxed">
                  {t('auth.waitingBody', {
                    gmail: pendingSignup.gmail,
                    fullName: pendingSignup.fullName,
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleModeSwitch('signin', pendingSignup.gmail)}
                className="w-full min-h-[48px] px-6 rounded-full bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#4A5058] text-sm font-bold shadow-lg shadow-black/25 flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>{t('auth.goToSignIn')}</span>
              </button>
            </div>
          ) : (
            /* Verification-code entry step (local-only sign-up, no server) */
            <form onSubmit={handleVerifyCodeSubmit} className="px-6 pt-4 pb-6 space-y-4" noValidate>
              <h1 className="text-2xl font-bold tracking-tight text-white text-center">
                {t('auth.verifyGmailTitle')}
              </h1>

              <div className="rounded-2xl bg-[#1F2328]/80 border border-[#3A3F45] p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <CheckCircle2 className="w-4 h-4 text-[#E8EAED] shrink-0" />
                  <span>{t('auth.verifyQueued')}</span>
                </div>
                <p className="text-xs text-[#E8EAED] leading-relaxed">
                  {t('auth.verifyBody', {
                    gmail: pendingSignup.gmail,
                    fullName: pendingSignup.fullName,
                  })}
                </p>
                <p className="text-[11px] text-[#9AA0A6] leading-snug pt-1 border-t border-[#3A3F45]">
                  {t('auth.verifyPlaceholderNote')}
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="signup-code"
                  className="block text-xs font-semibold tracking-wide text-[#E8EAED] ps-1"
                >
                  {t('auth.verificationCode')}
                </label>
                <div className="relative flex items-center">
                  <KeyRound className="w-4 h-4 text-[#E8EAED] absolute start-4 pointer-events-none" />
                  <input
                    id="signup-code"
                    name="verificationCode"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    value={verificationCode}
                    onChange={(e) => {
                      setVerificationCode(e.target.value);
                      if (verifyNotice) setVerifyNotice(null);
                    }}
                    placeholder={t('auth.enterCodePlaceholder')}
                    className="w-full min-h-[48px] ps-11 pe-4 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] font-mono tracking-widest text-start"
                  />
                </div>
              </div>

              {verifyNotice && (
                <div
                  role="status"
                  className="flex items-start gap-2 px-3.5 py-2.5 rounded-2xl bg-[#1F2328]/90 border border-[#4A5058] text-xs text-[#E8EAED] leading-snug"
                >
                  <AlertCircle className="w-4 h-4 text-[#E8EAED] shrink-0 mt-0.5" />
                  <span>{verifyNotice}</span>
                </div>
              )}

              <button
                type="submit"
                className="w-full min-h-[48px] px-6 rounded-full bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#4A5058] text-sm font-bold shadow-lg shadow-black/25 flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
              >
                <span>{t('auth.verifyCodeBtn')}</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleEditSignUp}
                  className="min-h-[44px] px-3 rounded-full bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <BackIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('auth.newSignUpBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('signin', pendingSignup.gmail)}
                  className="min-h-[44px] px-3 rounded-full bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('auth.signIn')}</span>
                </button>
              </div>
            </form>
          )
        ) : (
          /* Sign Up Form in frosted glass card */
          <form onSubmit={handleSignUpSubmit} className="px-6 pt-4 pb-6 space-y-3.5" noValidate>
            <h1 className="text-3xl font-bold tracking-tight text-white text-center pb-1">
              {t('auth.registerHeading')}
            </h1>

            <div className="space-y-3">
              <div>
                <label htmlFor="signup-fullname" className="sr-only">
                  {t('auth.fullNameLabel')}
                </label>
                <div className="relative flex items-center">
                  <User className="w-4 h-4 text-[#E8EAED] absolute start-4 pointer-events-none" />
                  <input
                    id="signup-fullname"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      if (signupError) setSignupError(null);
                    }}
                    placeholder={t('auth.fullNamePlaceholder')}
                    className="w-full min-h-[48px] ps-11 pe-4 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] transition-colors text-start"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="signup-username" className="sr-only">
                  {t('auth.usernameLabel')}
                </label>
                <div className="relative flex items-center">
                  <AtSign className="w-4 h-4 text-[#E8EAED] absolute start-4 pointer-events-none" />
                  <input
                    id="signup-username"
                    name="signupUsername"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={signupUsername}
                    onChange={(e) => {
                      setSignupUsername(e.target.value);
                      if (signupError) setSignupError(null);
                    }}
                    placeholder={t('auth.signupUsernamePlaceholder')}
                    className="w-full min-h-[48px] ps-11 pe-4 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] font-mono transition-colors text-start"
                  />
                </div>
                <p className="text-[11px] text-[#9AA0A6] leading-snug mt-1.5 px-4">
                  {t('auth.signupUsernameHint')}
                </p>
              </div>

              <div>
                <label htmlFor="signup-gmail" className="sr-only">
                  {t('auth.gmailLabel')}
                </label>
                <div className="relative flex items-center">
                  <Mail className="w-4 h-4 text-[#E8EAED] absolute start-4 pointer-events-none" />
                  <input
                    id="signup-gmail"
                    name="gmail"
                    type="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={gmail}
                    onChange={(e) => {
                      setGmail(e.target.value);
                      if (signupError) setSignupError(null);
                    }}
                    placeholder={t('auth.gmailPlaceholder')}
                    className="w-full min-h-[48px] ps-11 pe-4 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] font-mono transition-colors text-start"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="signup-password" className="sr-only">
                  {t('auth.passwordLabel')}
                </label>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-[#E8EAED] absolute start-4 pointer-events-none" />
                  <input
                    id="signup-password"
                    name="signupPassword"
                    type={showSignupPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={signupPassword}
                    onChange={(e) => {
                      setSignupPassword(e.target.value);
                      if (signupError) setSignupError(null);
                    }}
                    placeholder={t('auth.createPasswordPlaceholder')}
                    className="w-full min-h-[48px] ps-11 pe-12 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] transition-colors text-start"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignupPassword((prev) => !prev)}
                    aria-label={
                      showSignupPassword ? t('auth.hidePassword') : t('auth.showPassword')
                    }
                    className="absolute end-1.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#9AA0A6] hover:text-white cursor-pointer"
                  >
                    {showSignupPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {signupError && (
              <div
                role="alert"
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-[#1F2328]/90 border border-[#4A5058] text-xs font-medium text-white"
              >
                <AlertCircle className="w-4 h-4 text-[#E8EAED] shrink-0" />
                <span>{signupError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSigningUp}
              className="w-full min-h-[48px] px-6 rounded-full bg-[#3A3F45] hover:bg-[#464C54] disabled:opacity-60 text-white border border-[#4A5058] text-sm font-bold shadow-lg shadow-black/25 flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
            >
              <span>{isSigningUp ? t('auth.creatingAccount') : t('auth.createAccountBtn')}</span>
            </button>

            <p className="text-center text-xs text-[#9AA0A6] pt-0.5">
              {t('auth.haveAccount')}{' '}
              <button
                type="button"
                onClick={() => handleModeSwitch('signin')}
                className="font-bold text-white hover:text-[#E8EAED] underline underline-offset-2 cursor-pointer"
              >
                {t('auth.loginLink')}
              </button>
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
