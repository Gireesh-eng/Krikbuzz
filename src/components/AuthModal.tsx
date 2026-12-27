import React, { useEffect, useRef, useState } from 'react';
import { CircleNotch, Eye, EyeSlash, X } from '@phosphor-icons/react';
import { api, ApiError } from '../lib/api';
import type { PublicUser } from '../shared/types';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: PublicUser) => void;
}

const STADIUM_IMAGE = '/src/assets/images/cricket_stadium_night_1797829987798.jpg';

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusTimer = window.setTimeout(() => {
      const targetId = modeRef.current === 'signup' ? 'auth-name' : 'auth-email';
      document.getElementById(targetId)?.focus({ preventScroll: true });
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current && window.requestAnimationFrame(() => {
        previousFocusRef.current?.focus({ preventScroll: true });
      });
    };
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const res = await api.signup({ email: email.trim(), password, name: name.trim() });
        onAuthenticated(res.token, res.user);
      } else {
        const res = await api.login({ email: email.trim(), password });
        onAuthenticated(res.token, res.user);
      }
      setPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to authenticate right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="animate-kb-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-black/65 md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Zomato Sushi Bottom Sheet on mobile -> Elevated Centered Card on desktop */}
      <div
        ref={dialogRef}
        className="animate-kb-dialog grid max-h-[92dvh] w-full max-w-[740px] grid-cols-1 overflow-y-auto overscroll-contain rounded-t-[24px] bg-white shadow-[0_24px_64px_-16px_rgba(0,0,0,0.45)] md:grid-cols-12 md:overflow-hidden md:rounded-[20px]"
      >
        {/* Left brand panel (desktop) */}
        <div className="relative hidden flex-col justify-between overflow-hidden bg-[#0B1F17] p-8 md:col-span-5 md:flex">
          <img
            src={STADIUM_IMAGE}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071610] via-[#0B1F17]/75 to-[#0B1F17]/50"
          />

          <div className="relative z-10 flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0D5C3E]">
              <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 text-white" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.9" />
                <path d="M5.5 7.5c3.6 1.5 6.4 4.3 7.9 7.9M10.6 3.5c3.9 2.2 7.1 5.4 9.3 9.3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2 1.8" strokeLinecap="round" />
              </svg>
            </div>
            <span className="font-display text-lg font-extrabold tracking-[-0.025em] text-white">
              Krikbuzz
            </span>
          </div>

          <div className="relative z-10 space-y-3">
            <h3 className="font-display text-[26px] font-extrabold leading-[1.12] tracking-[-0.025em] text-white">
              Every ball, every call, live.
            </h3>
            <p className="text-sm leading-relaxed text-[#C6D5CD]">
              Predict upcoming overs, climb the live leaderboard, and join match chat in one tap.
            </p>
          </div>
        </div>

        {/* Right form sheet */}
        <div className="px-5 pb-6 pt-3 sm:px-7 sm:py-7 md:col-span-7">
          {/* Mobile grab handle */}
          <div className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-[#D8DADF] md:hidden" aria-hidden="true" />

          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="auth-modal-title" className="font-display text-2xl font-extrabold tracking-[-0.025em] text-[#1C1C1C]">
                {mode === 'login' ? 'Welcome back' : 'Create account'}
              </h2>
              <p className="mt-1 text-xs text-[#696969]">
                {mode === 'login'
                  ? 'Sign in to predict overs and chat live.'
                  : 'Join Krikbuzz free as a fan.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign in dialog"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F4F4F6] text-[#4A515D] transition-colors hover:bg-[#E6E8ED] hover:text-[#1A1D21]"
            >
              <X size={18} weight="bold" />
            </button>
          </div>

          {/* Sushi segmented pill switch */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mt-5 grid grid-cols-2 rounded-xl bg-[#F4F4F6] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => { setMode('login'); setError(null); }}
              className={`min-h-[40px] rounded-[9px] text-xs font-bold transition-colors ${
                mode === 'login'
                  ? 'bg-white text-[#1A1D21] shadow-[0_1px_4px_rgba(16,24,32,0.1)]'
                  : 'text-[#5F6672] hover:text-[#1A1D21]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => { setMode('signup'); setError(null); }}
              className={`min-h-[40px] rounded-[9px] text-xs font-bold transition-colors ${
                mode === 'signup'
                  ? 'bg-white text-[#1A1D21] shadow-[0_1px_4px_rgba(16,24,32,0.1)]'
                  : 'text-[#5F6672] hover:text-[#1A1D21]'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-semibold text-[#3F434A]">
                  Your name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  minLength={2}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Rohan Mehta"
                  className="kb-field mt-1.5"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-[#3F434A]">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="kb-field mt-1.5"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-[#3F434A]">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'signup' ? 6 : 1}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'Min 6 characters' : 'Enter your password'}
                  className="kb-field pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-[#5F6672] transition-colors hover:bg-[#ECECEF] hover:text-[#1A1D21]"
                >
                  {showPassword ? <EyeSlash size={17} weight="regular" /> : <Eye size={17} weight="regular" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[#FBCFD3] bg-[#FFF1F2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="kb-btn-turf w-full min-h-[46px] text-sm"
            >
              {submitting ? (
                <>
                  <CircleNotch size={17} weight="bold" className="animate-spin" />
                  {mode === 'login' ? 'Signing in...' : 'Creating account...'}
                </>
              ) : mode === 'login' ? (
                'Continue'
              ) : (
                'Create account'
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
