import React, { useState } from 'react';
import { AlertCircle, Cpu, Eye, EyeOff, Lock, LogIn, User } from 'lucide-react';

export interface AuthSession {
  username: string;
  token: string;
}

interface LoginScreenProps {
  onLoginSuccess: (session: AuthSession) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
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
        | { token?: string; username?: string; error?: string }
        | null;

      if (!res.ok || !data?.token || !data?.username) {
        setError(data?.error || 'Wrong username or password');
        setPassword('');
        return;
      }

      onLoginSuccess({
        username: data.username,
        token: data.token,
      });
    } catch {
      setError('Unable to sign in right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-hidden bg-[#0f1722] text-slate-100 flex flex-col items-center justify-center px-4 py-6">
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
              S7 Ladder Simulator · Operator Login
            </p>
          </div>
        </div>

        {/* Sign-in Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="login-username"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
            >
              Username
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
                placeholder="Enter username"
                disabled={isSubmitting}
                className="w-full min-h-[48px] pl-10 pr-3 rounded-lg bg-[#0d1623] border border-[#2d4462] focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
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
      </div>
    </div>
  );
};
