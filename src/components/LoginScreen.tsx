import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Crown,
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
import {
  clearPendingSignup,
  loadPendingSignup,
  registerLocalAccount,
  verifyLocalAccountLogin,
} from '../engine/projectStorage';
import { verifyBuiltinAccountLogin } from '../engine/offlineAuth';

export type { AuthSession };

interface LoginScreenProps {
  onLoginSuccess: (session: AuthSession) => void;
}

type AuthMode = 'signin' | 'signup';

const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [mode, setMode] = useState<AuthMode>('signin');

  // Sign In state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sign Up state (pending local registration + placeholder Gmail verification step)
  const [fullName, setFullName] = useState('');
  const [gmail, setGmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [signupIsVip, setSignupIsVip] = useState(false);
  const [signupError, setSignupError] = useState<string | null>(null);
  const [pendingSignup, setPendingSignup] = useState<PendingSignupRecord | null>(() =>
    loadPendingSignup()
  );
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
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError('Wrong username or password');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUser, password }),
      });

      const data = (await res.json().catch(() => null)) as
        | { token?: string; username?: string; isVip?: boolean; error?: string }
        | null;

      if (res.ok && data?.token && data?.username) {
        const canonicalKey = data.username.trim().toLowerCase();
        clearPendingSignup();
        setPendingSignup(null);
        onLoginSuccess({
          username: data.username,
          accountKey: canonicalKey,
          token: data.token,
          isVip: Boolean(data.isVip),
        });
        return;
      }

      // Offline fallback (APK / no server): built-in operator accounts
      // navid / matin, verified locally against the same salted scrypt
      // hashes as server.ts. No plaintext password is stored.
      const builtinMatch = await verifyBuiltinAccountLogin(trimmedUser, password);
      if (builtinMatch) {
        const canonicalKey = builtinMatch.username.trim().toLowerCase();
        clearPendingSignup();
        setPendingSignup(null);
        onLoginSuccess({
          username: builtinMatch.username,
          accountKey: canonicalKey,
          token: `offline_${builtinMatch.username}`,
          isVip: Boolean(builtinMatch.isVip),
        });
        return;
      }

      // Check locally registered accounts stored in localStorage
      const localMatch = verifyLocalAccountLogin(trimmedUser, password);
      if (localMatch) {
        const canonicalKey = localMatch.gmail.trim().toLowerCase();
        clearPendingSignup();
        setPendingSignup(null);
        onLoginSuccess({
          username: localMatch.fullName || localMatch.gmail,
          accountKey: canonicalKey,
          token: `local_${localMatch.id}`,
          isVip: Boolean(localMatch.isVip),
        });
        return;
      }

      setError(data?.error || 'Wrong username or password');
      setPassword('');
    } catch {
      // Offline fallback (APK / no server): built-in operator accounts.
      const builtinMatch = await verifyBuiltinAccountLogin(trimmedUser, password);
      if (builtinMatch) {
        const canonicalKey = builtinMatch.username.trim().toLowerCase();
        clearPendingSignup();
        setPendingSignup(null);
        onLoginSuccess({
          username: builtinMatch.username,
          accountKey: canonicalKey,
          token: `offline_${builtinMatch.username}`,
          isVip: Boolean(builtinMatch.isVip),
        });
        return;
      }

      const localMatch = verifyLocalAccountLogin(trimmedUser, password);
      if (localMatch) {
        const canonicalKey = localMatch.gmail.trim().toLowerCase();
        clearPendingSignup();
        setPendingSignup(null);
        onLoginSuccess({
          username: localMatch.fullName || localMatch.gmail,
          accountKey: canonicalKey,
          token: `local_${localMatch.id}`,
          isVip: Boolean(localMatch.isVip),
        });
        return;
      }
      setError('Unable to sign in right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = fullName.trim();
    const trimmedGmail = gmail.trim().toLowerCase();

    if (!trimmedName) {
      setSignupError('Please enter your full name.');
      return;
    }
    if (!trimmedGmail || !GMAIL_REGEX.test(trimmedGmail)) {
      setSignupError('Please enter a valid @gmail.com address.');
      return;
    }
    if (!signupPassword) {
      setSignupError('Please enter a password.');
      return;
    }

    setSignupError(null);
    setVerifyNotice(null);
    const created = registerLocalAccount({
      fullName: trimmedName,
      gmail: trimmedGmail,
      password: signupPassword,
      isVip: signupIsVip,
    });
    setPendingSignup({
      fullName: created.fullName,
      gmail: created.gmail,
      isVip: created.isVip,
      status: 'pending_verification',
      createdAt: created.createdAt,
    });
    setVerificationCode('');
  };

  const handleVerifyCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = verificationCode.trim();
    if (!code) {
      setVerifyNotice('Enter the verification code when email delivery is active.');
      return;
    }
    setVerifyNotice(
      'Server-side code verification via the Arvan API is not connected yet. Your registration details are saved locally; you can sign in under Sign In with your Gmail and password.'
    );
  };

  const handleEditSignUp = () => {
    clearPendingSignup();
    setPendingSignup(null);
    setSignupIsVip(false);
    setVerificationCode('');
    setVerifyNotice(null);
    setSignupError(null);
  };

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-hidden overflow-y-auto bg-[#0f1722] text-slate-100 flex flex-col items-center justify-center px-4 py-6">
      <div className="w-full max-w-sm rounded-xl bg-[#162336] border border-[#2c4362] shadow-2xl overflow-hidden">
        {/* Industrial SIMATIC Header */}
        <div className="bg-[#1a2b42] border-b border-[#2c4362] px-5 py-4 flex items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-[#0f1c2e] border border-sky-500/40 flex items-center justify-center text-sky-400 shrink-0">
            <Cpu className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold tracking-tight text-slate-100 truncate">
              SIMATIC LAD Studio Mobile
            </h1>
            <p className="text-xs text-sky-300/90 font-mono">
              S7 Ladder Simulator · Operator Access
            </p>
          </div>
        </div>

        {/* Sign In / Sign Up Switcher */}
        <div className="px-5 pt-4">
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0d1623] border border-[#253a54]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => handleModeSwitch('signin')}
              className={`min-h-[44px] rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'signin'
                  ? 'bg-[#223957] text-sky-200 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span>Sign In</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => handleModeSwitch('signup')}
              className={`min-h-[44px] rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-[#223957] text-sky-200 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Sign Up</span>
            </button>
          </div>
        </div>

        {mode === 'signin' ? (
          /* Existing Operator + Local Account Sign-in Form */
          <form onSubmit={handleSignInSubmit} className="p-5 space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="login-username"
                className="block text-xs font-semibold tracking-wide text-slate-300"
              >
                Username or Gmail
              </label>
              <div className="relative flex items-center">
                <User className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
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
                  placeholder="Enter username or Gmail"
                  disabled={isSubmitting}
                  className="w-full min-h-[48px] pl-10 pr-3 rounded-lg bg-[#0d1623] border border-[#2d4462] focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold tracking-wide text-slate-300"
              >
                Password
              </label>
              <div className="relative flex items-center">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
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
                  placeholder="Enter password"
                  disabled={isSubmitting}
                  className="w-full min-h-[48px] pl-10 pr-12 rounded-lg bg-[#0d1623] border border-[#2d4462] focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-red-950/70 border border-red-500/60 text-xs font-medium text-red-200"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[48px] px-4 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white border border-sky-400/60 text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.98] cursor-pointer"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              <span>{isSubmitting ? 'Signing in…' : 'Sign In'}</span>
            </button>
          </form>
        ) : pendingSignup ? (
          /* Verification-code entry step (placeholder pending Arvan API wiring) */
          <form onSubmit={handleVerifyCodeSubmit} className="p-5 space-y-4" noValidate>
            <div className="rounded-lg bg-[#0f1c2e] border border-sky-500/40 p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-200">
                <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Verification code step queued</span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                A verification code will be sent to{' '}
                <span className="font-mono font-semibold text-sky-300 break-all">
                  {pendingSignup.gmail}
                </span>{' '}
                for <span className="font-semibold">{pendingSignup.fullName}</span> (
                {pendingSignup.isVip ? 'VIP account' : 'Normal account'}).
              </p>
              <p className="text-[11px] text-amber-200/90 leading-snug pt-1 border-t border-[#233854]">
                Placeholder mode: pending sign-up and VIP status are stored locally only. Email
                sending and server-side approval will be connected later via the Arvan API.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="signup-code"
                className="block text-xs font-semibold tracking-wide text-slate-300"
              >
                Verification Code
              </label>
              <div className="relative flex items-center">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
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
                  placeholder="Enter 6-digit code"
                  className="w-full min-h-[48px] pl-10 pr-3 rounded-lg bg-[#0d1623] border border-[#2d4462] focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500 font-mono tracking-widest"
                />
              </div>
            </div>

            {verifyNotice && (
              <div
                role="status"
                className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-950/60 border border-amber-500/50 text-xs text-amber-100 leading-snug"
              >
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{verifyNotice}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white border border-sky-400/60 text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.98] cursor-pointer"
            >
              <span>Verify Code</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleEditSignUp}
                className="min-h-[44px] px-3 rounded-lg bg-[#101c2c] hover:bg-[#192b42] text-slate-200 border border-[#2c4362] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>New Sign Up</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('signin', pendingSignup.gmail)}
                className="min-h-[44px] px-3 rounded-lg bg-[#101c2c] hover:bg-[#192b42] text-sky-200 border border-[#2c4362] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>Sign In</span>
              </button>
            </div>
          </form>
        ) : (
          /* Sign Up Form with Admin VIP checkbox */
          <form onSubmit={handleSignUpSubmit} className="p-5 space-y-3.5" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="signup-fullname"
                className="block text-xs font-semibold tracking-wide text-slate-300"
              >
                Full Name
              </label>
              <div className="relative flex items-center">
                <User className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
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
                  placeholder="Enter full name"
                  className="w-full min-h-[48px] pl-10 pr-3 rounded-lg bg-[#0d1623] border border-[#2d4462] focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="signup-gmail"
                className="block text-xs font-semibold tracking-wide text-slate-300"
              >
                Gmail Address
              </label>
              <div className="relative flex items-center">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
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
                  placeholder="name@gmail.com"
                  className="w-full min-h-[48px] pl-10 pr-3 rounded-lg bg-[#0d1623] border border-[#2d4462] focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500 font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="signup-password"
                className="block text-xs font-semibold tracking-wide text-slate-300"
              >
                Password
              </label>
              <div className="relative flex items-center">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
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
                  placeholder="Create password"
                  className="w-full min-h-[48px] pl-10 pr-12 rounded-lg bg-[#0d1623] border border-[#2d4462] focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowSignupPassword((prev) => !prev)}
                  aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showSignupPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Admin VIP toggle */}
            <label
              htmlFor="signup-vip-checkbox"
              className="flex items-start gap-2.5 min-h-[44px] p-2.5 rounded-lg bg-[#0d1623] border border-[#253a54] cursor-pointer select-none"
            >
              <input
                id="signup-vip-checkbox"
                type="checkbox"
                checked={signupIsVip}
                onChange={(e) => setSignupIsVip(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#35537a] bg-[#132033] text-sky-500 focus:ring-sky-400 cursor-pointer shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>VIP account</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                  Admin setting: grants access to JSON Export / Import (unchecked = normal account).
                </p>
              </div>
            </label>

            {signupError && (
              <div
                role="alert"
                className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-red-950/70 border border-red-500/60 text-xs font-medium text-red-200"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{signupError}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white border border-sky-400/60 text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.98] cursor-pointer"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>Create Account</span>
            </button>

            <p className="text-[11px] text-slate-400 text-center leading-snug">
              Registration & VIP flag save locally; Arvan API approval will be connected later.
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
