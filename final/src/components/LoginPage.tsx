import React, { useState } from 'react';
import { AlertCircle, Loader2, LogIn, UserPlus, UserRound } from 'lucide-react';
import { MIN_PASSWORD_LENGTH, signIn, signInAsGuest, signUp, type SessionUser } from '../lib/auth';

interface LoginPageProps {
  onSignedIn: (user: SessionUser) => void;
  notice?: string | null;
}

// Login page: log in, create an account, or continue as guest.
export const LoginPage: React.FC<LoginPageProps> = ({ onSignedIn, notice }) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Switches between the Log in and Create account tabs.
  const switchMode = (next: 'login' | 'signup') => {
    setMode(next);
    setError(null);
    setPassword('');
    setConfirm('');
  };

  // Logs in or creates the account, depending on the tab.
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'signup' && password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const user = mode === 'login' ? await signIn(email, password) : await signUp(email, password);
      onSignedIn(user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  // Continue as guest.
  const handleGuest = async () => {
    setError(null);
    setBusy(true);
    try {
      onSignedIn(await signInAsGuest());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not continue as guest.');
    } finally {
      setBusy(false);
    }
  };

  const input =
    'mt-1.5 w-full rounded-[14px] border border-[#E2DAF5] bg-[#FAF8FE] px-4 py-3 text-[15px] text-[#111111] focus:outline-none focus:border-[#6C5CE7] focus:bg-white transition-colors';

  return (
    <div className="grid grid-cols-1 min-[900px]:grid-cols-2 gap-10 items-center">
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 bg-[#E53935] inline-block" aria-hidden="true" />
          <span className="text-[14px] font-bold tracking-[0.25em] uppercase text-[#6C5CE7]">
            Lost &amp; Found Matching
          </span>
        </div>
        <h1 className="font-display font-semibold text-[#111111] text-[40px] min-[900px]:text-[58px] leading-[1.08] tracking-tight">
          Welcome to
          <br />
          FindMatch.
        </h1>
        <p className="text-[17px] leading-relaxed text-[#333333] max-w-[440px]">
          Log in to search the found-items database with a photo and a description of your lost item. Matches are ranked, and you confirm ownership in person with lost-and-found staff.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        aria-label={mode === 'login' ? 'Log in form' : 'Create account form'}
        className="bg-white rounded-[24px] p-7 md:p-10 shadow-[0_18px_40px_rgba(60,70,120,0.1)] space-y-5"
      >
        <div className="flex rounded-[14px] bg-[#F3EEFB] p-1" role="tablist">
          {(['login', 'signup'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => switchMode(m)}
              className={`flex-1 py-2.5 rounded-[11px] text-sm font-semibold transition-colors cursor-pointer ${
                mode === m ? 'bg-white text-[#6C5CE7] shadow-sm' : 'text-[#6B6B80]'
              }`}
            >
              {m === 'login' ? 'Log in' : 'Create account'}
            </button>
          ))}
        </div>

        <label className="block text-sm font-semibold text-[#111111]">
          Email
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={input}
            required
          />
        </label>

        <label className="block text-sm font-semibold text-[#111111]">
          Password
          <input
            id="auth-password"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={input}
            required
          />
        </label>

        {mode === 'signup' && (
          <label className="block text-sm font-semibold text-[#111111]">
            Confirm password
            <input
              id="auth-confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={input}
              required
            />
            <span className="block mt-1 text-xs font-normal text-[#6B6B80]">
              At least {MIN_PASSWORD_LENGTH} characters.
            </span>
          </label>
        )}

        {!error && notice && (
          <div role="alert" className="rounded-[14px] bg-[#FFFBEB] border border-[#F5C518]/60 px-4 py-3 flex items-center gap-2.5 text-sm text-[#333333]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-[14px] bg-[#FEF2F2] border border-[#E53935]/30 px-4 py-3 flex items-center gap-2.5 text-sm text-[#B91C1C]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-2 bg-[#6C5CE7] text-white font-medium text-[16px] rounded-[16px] px-6 py-[15px] shadow-[0_12px_26px_rgba(108,92,231,0.3)] hover:bg-[#5D4CE0] transition-colors cursor-pointer disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : mode === 'login' ? (
            <LogIn className="w-4 h-4" />
          ) : (
            <UserPlus className="w-4 h-4" />
          )}
          {mode === 'login' ? 'Log in' : 'Create account'}
        </button>

        <div className="flex items-center gap-3 text-xs text-[#6B6B80]" aria-hidden="true">
          <span className="flex-1 h-px bg-[#E2DAF5]" />
          or
          <span className="flex-1 h-px bg-[#E2DAF5]" />
        </div>

        <button
          type="button"
          onClick={handleGuest}
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-2 border border-[#E2DAF5] bg-white text-[#6C5CE7] font-medium text-[15px] rounded-[16px] px-6 py-[13px] hover:border-[#6C5CE7] transition-colors cursor-pointer disabled:opacity-60"
        >
          <UserRound className="w-4 h-4" />
          Continue as guest
        </button>
        <p className="text-center text-xs text-[#6B6B80]">
          Guests can search and view results. No account needed.
        </p>
      </form>
    </div>
  );
};
