import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  AtSign,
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
import { API_CONFIGURED, apiUrl } from '../config';
import {
  clearPendingSignup,
  loadPendingSignup,
  registerLocalAccount,
  verifyLocalAccountLogin,
} from '../engine/projectStorage';
import { verifyBuiltinAccountLogin } from '../engine/offlineAuth';

export type { AuthSession };

interface LoginScreenProps {
  onLoginSuccess: (session: AuthSession, rememberMe?: boolean) => void;
}

type AuthMode = 'signin' | 'signup';

const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;

const STAR_FIELD: Array<{
  cx: number;
  cy: number;
  r: number;
  opacity: number;
  twinkle?: boolean;
}> = [
  { cx: 52, cy: 48, r: 1.1, opacity: 0.75 },
  { cx: 118, cy: 92, r: 0.8, opacity: 0.55 },
  { cx: 185, cy: 36, r: 1.4, opacity: 0.9, twinkle: true },
  { cx: 248, cy: 118, r: 0.9, opacity: 0.6 },
  { cx: 312, cy: 62, r: 1.2, opacity: 0.8 },
  { cx: 388, cy: 28, r: 0.75, opacity: 0.5 },
  { cx: 452, cy: 104, r: 1.3, opacity: 0.85, twinkle: true },
  { cx: 526, cy: 52, r: 0.85, opacity: 0.6 },
  { cx: 604, cy: 132, r: 1.1, opacity: 0.7 },
  { cx: 678, cy: 42, r: 1.5, opacity: 0.95, twinkle: true },
  { cx: 745, cy: 88, r: 0.8, opacity: 0.55 },
  { cx: 816, cy: 34, r: 1.15, opacity: 0.8 },
  { cx: 892, cy: 110, r: 0.95, opacity: 0.65 },
  { cx: 964, cy: 56, r: 1.25, opacity: 0.85, twinkle: true },
  { cx: 1038, cy: 142, r: 0.85, opacity: 0.5 },
  { cx: 1112, cy: 38, r: 1.3, opacity: 0.88 },
  { cx: 1186, cy: 94, r: 0.9, opacity: 0.6 },
  { cx: 1260, cy: 48, r: 1.45, opacity: 0.9, twinkle: true },
  { cx: 1335, cy: 124, r: 0.8, opacity: 0.55 },
  { cx: 1396, cy: 66, r: 1.1, opacity: 0.75 },
  { cx: 88, cy: 176, r: 0.8, opacity: 0.5 },
  { cx: 162, cy: 214, r: 1.1, opacity: 0.65 },
  { cx: 274, cy: 184, r: 1.35, opacity: 0.82, twinkle: true },
  { cx: 348, cy: 238, r: 0.75, opacity: 0.45 },
  { cx: 422, cy: 166, r: 1.0, opacity: 0.65 },
  { cx: 504, cy: 222, r: 0.9, opacity: 0.55 },
  { cx: 580, cy: 190, r: 1.3, opacity: 0.78 },
  { cx: 656, cy: 248, r: 0.85, opacity: 0.48 },
  { cx: 734, cy: 172, r: 1.15, opacity: 0.72, twinkle: true },
  { cx: 842, cy: 212, r: 0.8, opacity: 0.52 },
  { cx: 928, cy: 164, r: 1.2, opacity: 0.75 },
  { cx: 1012, cy: 230, r: 0.9, opacity: 0.55 },
  { cx: 1094, cy: 182, r: 1.35, opacity: 0.85, twinkle: true },
  { cx: 1170, cy: 226, r: 0.75, opacity: 0.45 },
  { cx: 1252, cy: 168, r: 1.05, opacity: 0.68 },
  { cx: 1348, cy: 204, r: 1.2, opacity: 0.72 },
  { cx: 134, cy: 294, r: 0.8, opacity: 0.42 },
  { cx: 296, cy: 312, r: 1.05, opacity: 0.55 },
  { cx: 486, cy: 288, r: 0.85, opacity: 0.46 },
  { cx: 790, cy: 296, r: 1.1, opacity: 0.58 },
  { cx: 988, cy: 314, r: 0.8, opacity: 0.42 },
  { cx: 1216, cy: 284, r: 1.1, opacity: 0.54 },
];

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [mode, setMode] = useState<AuthMode>('signin');

  // Sign In state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sign Up state (pending local registration + placeholder Gmail verification step)
  const [fullName, setFullName] = useState('');
  const [signupUsername, setSignupUsername] = useState('');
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
    setShowForgotHelp(false);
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
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUser, password }),
      });

      const data = (await res.json().catch(() => null)) as
        | { token?: string; username?: string; isVip?: boolean; error?: string; errorCode?: string }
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
          },
          rememberMe
        );
        return;
      }

      if (data?.errorCode === 'pending_approval') {
        setError('Your registration is waiting for Navid\u2019s approval.');
        setPassword('');
        return;
      }
      if (data?.errorCode === 'suspended') {
        setError('This account is suspended.');
        setPassword('');
        return;
      }
      if (data?.errorCode === 'expired') {
        setError('This account has expired. Ask Navid to renew it.');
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
            },
            rememberMe
          );
          return;
        }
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
        onLoginSuccess(
          {
            username: builtinMatch.username,
            accountKey: canonicalKey,
            token: `offline_${builtinMatch.username}`,
            isVip: Boolean(builtinMatch.isVip),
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
            },
            rememberMe
          );
          return;
        }
      }
      setError('Unable to sign in right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = fullName.trim();
    const trimmedUsername = signupUsername.trim().toLowerCase();
    const trimmedGmail = gmail.trim().toLowerCase();

    if (!trimmedName) {
      setSignupError('Please enter your full name.');
      return;
    }
    if (!/^[a-z0-9_]{3,20}$/.test(trimmedUsername)) {
      setSignupError('Please choose a username: 3-20 characters, letters, numbers or underscore.');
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

    // Free API configured: the registration goes to the server as
    // `pending`. Navid approves it in /admin; only then can it sign in.
    if (API_CONFIGURED) {
      try {
        const res = await fetch(apiUrl('/api/auth/signup'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: trimmedName,
            username: trimmedUsername,
            gmail: trimmedGmail,
            password: signupPassword,
            isVip: signupIsVip,
          }),
        });
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        if (!res.ok) {
          setSignupError(data?.error || 'Registration failed. Please try again.');
          return;
        }
        setPendingSignup({
          fullName: trimmedName,
          gmail: trimmedGmail,
          isVip: signupIsVip,
          status: 'pending_approval',
          createdAt: Date.now(),
        });
        setVerificationCode('');
        return;
      } catch {
        // API unreachable: fall through to the local-only registration
        // below so the user is not left with nothing. Note: a local-only
        // registration cannot sign in while the API is configured — it
        // must be re-submitted once the API is reachable.
        setVerifyNotice('The server could not be reached, so this registration was saved on this device only. Please re-register when you are online so Navid can approve it.');
      }
    }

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
      'Server-side code verification is not connected yet. Your registration details are saved locally; you can sign in under Sign In with your Gmail and password.'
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
    <div className="relative min-h-[100dvh] w-full max-w-full overflow-x-hidden overflow-y-auto bg-[#1F2328] text-[#E8EAED] flex flex-col items-center justify-center px-4 py-8">
      {/* Monochrome Night Mountain & Evergreen Forest Starry-Sky Backdrop (CSS + Inline SVG) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      >
        {/* Strict grey-black nocturnal sky gradient */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, #16191D 0%, #1F2328 32%, #23272C 60%, #2A2E33 82%, #1F2328 100%)',
          }}
        />

        {/* Subtle monochrome moonlit horizon mist */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 80% 52% at 50% 62%, rgba(232, 234, 237, 0.08) 0%, rgba(58, 63, 69, 0.22) 42%, rgba(31, 35, 40, 0) 76%)',
          }}
        />

        {/* Starry sky, crescent moon glow, layered alpine ridges, and pine forest silhouettes */}
        <svg
          className="absolute inset-0 w-full h-full"
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMax slice"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
              <stop offset="45%" stopColor="#E8EAED" stopOpacity="0.11" />
              <stop offset="100%" stopColor="#2A2E33" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="farMountainGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3A3F45" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#2A2E33" stopOpacity="0.96" />
            </linearGradient>
            <linearGradient id="midMountainGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2F343A" />
              <stop offset="100%" stopColor="#23272C" />
            </linearGradient>
            <linearGradient id="nearMountainGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#23272C" />
              <stop offset="100%" stopColor="#1A1D21" />
            </linearGradient>
            <linearGradient id="mistBand" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#9AA0A6" stopOpacity="0" />
              <stop offset="55%" stopColor="#9AA0A6" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#1F2328" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Starfield */}
          <g>
            {STAR_FIELD.map((star, idx) => (
              <circle
                key={idx}
                cx={star.cx}
                cy={star.cy}
                r={star.r}
                fill="#E8EAED"
                opacity={star.opacity}
                className={star.twinkle ? 'animate-pulse' : undefined}
              />
            ))}
          </g>

          {/* Soft nocturnal moon halo & crescent in upper-right sky */}
          <g transform="translate(1150, 145)">
            <circle cx="0" cy="0" r="95" fill="url(#moonGlow)" />
            <path
              d="M 10 -24 A 24 24 0 1 0 24 14 A 19 19 0 1 1 10 -24 Z"
              fill="#E8EAED"
              opacity="0.88"
            />
          </g>

          {/* Distant mountain range */}
          <path
            d="M0 635 L110 560 L215 596 L355 470 L495 572 L620 492 L760 568 L910 458 L1065 562 L1200 486 L1335 554 L1440 510 L1440 900 L0 900 Z"
            fill="url(#farMountainGrad)"
          />

          {/* Subtle mist veil between distant & mid ranges */}
          <rect x="0" y="510" width="1440" height="170" fill="url(#mistBand)" />

          {/* Mid-ground alpine peaks */}
          <path
            d="M0 688 L95 618 L240 538 L378 634 L525 544 L675 642 L820 526 L985 628 L1135 548 L1285 626 L1440 562 L1440 900 L0 900 Z"
            fill="url(#midMountainGrad)"
          />
          {/* Crisp moonlit ridge highlights */}
          <path
            d="M240 538 L315 588 M525 544 L608 598 M820 526 L908 582 M1135 548 L1212 588"
            stroke="#9AA0A6"
            strokeOpacity="0.28"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Near mountain foothills */}
          <path
            d="M0 738 L165 662 L320 726 L485 654 L665 734 L860 668 L1045 732 L1235 656 L1440 722 L1440 900 L0 900 Z"
            fill="url(#nearMountainGrad)"
          />

          {/* Foreground evergreen pine forest silhouette framing the bottom horizon */}
          <path
            d="M0 900 L0 790 L16 742 L30 784 L44 734 L60 782 L76 754 L92 788 L108 722 L124 778 L142 746 L158 790 L176 738 L194 786 L212 752 L228 792 L248 726 L266 782 L284 748 L302 794 L322 762 L340 796 L360 742 L378 790 L398 754 L416 798 L438 768 L458 804 L480 756 L498 800 L520 770 L542 806 L564 762 L584 804 L606 776 L628 810 L652 768 L674 808 L698 782 L720 814 L744 772 L766 808 L790 778 L814 812 L838 766 L860 804 L884 774 L908 808 L932 760 L954 800 L978 768 L1002 804 L1026 752 L1048 796 L1072 762 L1094 800 L1118 746 L1140 792 L1164 756 L1186 796 L1210 738 L1232 786 L1256 748 L1278 790 L1302 732 L1324 782 L1348 746 L1370 788 L1394 728 L1416 780 L1440 744 L1440 900 Z"
            fill="#16191D"
          />
          <path
            d="M0 900 L0 826 L28 794 L54 824 L82 788 L112 824 L140 796 L172 828 L206 792 L238 828 L272 798 L308 832 L344 804 L380 834 L418 808 L456 838 L496 814 L538 842 L580 818 L624 844 L670 822 L718 846 L766 820 L814 844 L862 818 L910 842 L958 814 L1006 838 L1054 810 L1102 836 L1150 806 L1198 834 L1246 800 L1294 830 L1342 796 L1390 826 L1440 792 L1440 900 Z"
            fill="#121417"
          />
        </svg>
      </div>

      {/* Centred Frosted Glassmorphism Auth Card */}
      <div className="relative z-10 w-full max-w-[390px] rounded-3xl bg-[#2A2E33]/80 backdrop-blur-xl border border-[#4A5058] shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden">
        {/* Subtle Brand Strip + Sign In / Sign Up Switcher */}
        <div className="px-6 pt-5 pb-1 space-y-3.5">
          <div className="flex items-center justify-center gap-2 text-xs font-medium text-[#E8EAED] tracking-wide">
            <Cpu className="w-4 h-4 text-[#E8EAED] shrink-0" />
            <span className="truncate">SIMATIC LAD Studio Mobile</span>
          </div>

          <div
            role="tablist"
            aria-label="Authentication mode"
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
              <span>Sign In</span>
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
              <span>Sign Up</span>
            </button>
          </div>
        </div>

        {mode === 'signin' ? (
          /* Glassmorphism Login Form */
          <form onSubmit={handleSignInSubmit} className="px-6 pt-4 pb-6 space-y-4" noValidate>
            <h1 className="text-3xl font-bold tracking-tight text-white text-center pb-1">
              Login
            </h1>

            <div className="space-y-3">
              <div>
                <label htmlFor="login-username" className="sr-only">
                  Username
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
                    placeholder="Username or Gmail"
                    disabled={isSubmitting}
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] transition-colors"
                  />
                  <User className="w-4 h-4 text-[#E8EAED] absolute left-4 pointer-events-none" />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="sr-only">
                  Password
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
                    placeholder="Password"
                    disabled={isSubmitting}
                    className="w-full min-h-[48px] pl-11 pr-12 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] transition-colors"
                  />
                  <Lock className="w-4 h-4 text-[#E8EAED] absolute left-4 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#9AA0A6] hover:text-white cursor-pointer"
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
                <span>Remember me</span>
              </label>

              <button
                type="button"
                onClick={() => setShowForgotHelp((prev) => !prev)}
                className="min-h-[44px] flex items-center text-[#E8EAED] hover:text-white hover:underline underline-offset-2 font-medium cursor-pointer whitespace-nowrap"
              >
                Forgot password?
              </button>
            </div>

            {showForgotHelp && (
              <div className="rounded-2xl bg-[#1F2328]/85 border border-[#3A3F45] px-3.5 py-2.5 text-xs text-[#E8EAED] leading-relaxed">
                Operator passwords for built-in accounts are managed on the server. Local accounts
                can create a new account under Register.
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
              <span>{isSubmitting ? 'Signing in…' : 'Login'}</span>
            </button>

            <p className="text-center text-xs text-[#9AA0A6] pt-1">
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => handleModeSwitch('signup')}
                className="font-bold text-white hover:text-[#E8EAED] underline underline-offset-2 cursor-pointer"
              >
                Register
              </button>
            </p>
          </form>
        ) : pendingSignup ? (
          pendingSignup.status === 'pending_approval' ? (
          /* Waiting for Navid's approval (free API sign-up) */
          <div className="px-6 pt-4 pb-6 space-y-4">
            <h1 className="text-2xl font-bold tracking-tight text-white text-center">
              Waiting for Approval
            </h1>
            <div className="rounded-2xl bg-[#1F2328]/80 border border-[#3A3F45] p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <CheckCircle2 className="w-4 h-4 text-[#E8EAED] shrink-0" />
                <span>Registration received</span>
              </div>
              <p className="text-xs text-[#E8EAED] leading-relaxed">
                Your registration for{' '}
                <span className="font-mono font-semibold text-white break-all">
                  {pendingSignup.gmail}
                </span>{' '}
                ({pendingSignup.fullName}
                {pendingSignup.isVip ? ', VIP requested' : ''}) was sent to
                Navid. You can sign in after he approves it in the admin panel.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleModeSwitch('signin', pendingSignup.gmail)}
              className="w-full min-h-[48px] px-6 rounded-full bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#4A5058] text-sm font-bold shadow-lg shadow-black/25 flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              <span>Go to Sign In</span>
            </button>
          </div>
          ) : (
          /* Verification-code entry step (local-only sign-up, no server) */
          <form onSubmit={handleVerifyCodeSubmit} className="px-6 pt-4 pb-6 space-y-4" noValidate>
            <h1 className="text-2xl font-bold tracking-tight text-white text-center">
              Verify Gmail
            </h1>

            <div className="rounded-2xl bg-[#1F2328]/80 border border-[#3A3F45] p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <CheckCircle2 className="w-4 h-4 text-[#E8EAED] shrink-0" />
                <span>Verification code step queued</span>
              </div>
              <p className="text-xs text-[#E8EAED] leading-relaxed">
                A verification code will be sent to{' '}
                <span className="font-mono font-semibold text-white break-all">
                  {pendingSignup.gmail}
                </span>{' '}
                for <span className="font-semibold">{pendingSignup.fullName}</span> (
                {pendingSignup.isVip ? 'VIP account' : 'Normal account'}).
              </p>
              <p className="text-[11px] text-[#9AA0A6] leading-snug pt-1 border-t border-[#3A3F45]">
                Placeholder mode: pending sign-up and VIP status are stored locally only. Email
                sending and server-side approval will be connected later via the free API.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="signup-code"
                className="block text-xs font-semibold tracking-wide text-[#E8EAED] pl-1"
              >
                Verification Code
              </label>
              <div className="relative flex items-center">
                <KeyRound className="w-4 h-4 text-[#E8EAED] absolute left-4 pointer-events-none" />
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
                  className="w-full min-h-[48px] pl-11 pr-4 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] font-mono tracking-widest"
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
              <span>Verify Code</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleEditSignUp}
                className="min-h-[44px] px-3 rounded-full bg-[#3A3F45] hover:bg-[#464C54] text-[#E8EAED] border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>New Sign Up</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('signin', pendingSignup.gmail)}
                className="min-h-[44px] px-3 rounded-full bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#4A5058] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>Sign In</span>
              </button>
            </div>
          </form>
          )
        ) : (
          /* Sign Up Form with Admin VIP checkbox in frosted glass card */
          <form onSubmit={handleSignUpSubmit} className="px-6 pt-4 pb-6 space-y-3.5" noValidate>
            <h1 className="text-3xl font-bold tracking-tight text-white text-center pb-1">
              Register
            </h1>

            <div className="space-y-3">
              <div>
                <label htmlFor="signup-fullname" className="sr-only">
                  Full Name
                </label>
                <div className="relative flex items-center">
                  <User className="w-4 h-4 text-[#E8EAED] absolute left-4 pointer-events-none" />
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
                    placeholder="Full name"
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] transition-colors"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="signup-username" className="sr-only">
                  Username
                </label>
                <div className="relative flex items-center">
                  <AtSign className="w-4 h-4 text-[#E8EAED] absolute left-4 pointer-events-none" />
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
                    placeholder="Username (for sign in, e.g. arminn)"
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] font-mono transition-colors"
                  />
                </div>
                <p className="text-[11px] text-[#9AA0A6] leading-snug mt-1.5 px-4">
                  3-20 characters, letters, numbers or underscore. If it is taken, choose another one.
                </p>
              </div>

              <div>
                <label htmlFor="signup-gmail" className="sr-only">
                  Gmail Address
                </label>
                <div className="relative flex items-center">
                  <Mail className="w-4 h-4 text-[#E8EAED] absolute left-4 pointer-events-none" />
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
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] font-mono transition-colors"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="signup-password" className="sr-only">
                  Password
                </label>
                <div className="relative flex items-center">
                  <Lock className="w-4 h-4 text-[#E8EAED] absolute left-4 pointer-events-none" />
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
                    className="w-full min-h-[48px] pl-11 pr-12 rounded-full bg-[#1F2328]/75 border border-[#4A5058] focus:border-[#E8EAED] focus:bg-[#1F2328]/90 focus:outline-none text-sm text-white placeholder:text-[#9AA0A6] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignupPassword((prev) => !prev)}
                    aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[#9AA0A6] hover:text-white cursor-pointer"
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

            {/* Admin VIP toggle */}
            <label
              htmlFor="signup-vip-checkbox"
              className="flex items-start gap-2.5 min-h-[44px] p-3 rounded-2xl bg-[#1F2328]/75 border border-[#3A3F45] cursor-pointer select-none"
            >
              <input
                id="signup-vip-checkbox"
                type="checkbox"
                checked={signupIsVip}
                onChange={(e) => setSignupIsVip(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#4A5058] bg-[#1F2328] accent-[#E8EAED] cursor-pointer shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Crown className="w-3.5 h-3.5 text-[#E8EAED] shrink-0" />
                  <span>VIP account</span>
                </div>
                <p className="text-[11px] text-[#9AA0A6] leading-snug mt-0.5">
                  Admin setting: grants access to JSON Export / Import (unchecked = normal account).
                </p>
              </div>
            </label>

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
              className="w-full min-h-[48px] px-6 rounded-full bg-[#3A3F45] hover:bg-[#464C54] text-white border border-[#4A5058] text-sm font-bold shadow-lg shadow-black/25 flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
            >
              <span>Create Account</span>
            </button>

            <p className="text-center text-xs text-[#9AA0A6] pt-0.5">
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => handleModeSwitch('signin')}
                className="font-bold text-white hover:text-[#E8EAED] underline underline-offset-2 cursor-pointer"
              >
                Login
              </button>
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
