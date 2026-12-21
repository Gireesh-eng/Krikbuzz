import React, { useEffect, useState } from 'react';

const SPLASH_KEY = 'krikbuzz_splash_seen_v1';

/**
 * Zomato-style sub-second launch splash screen:
 * Bold brand canvas, instant mark recognition, zero waiting spinner, smooth exit handoff.
 * Plays once per session so subsequent reloads jump directly to the live score.
 */
export function SplashScreen() {
  const [phase, setPhase] = useState<'show' | 'exit' | 'gone'>(() => {
    try {
      if (sessionStorage.getItem(SPLASH_KEY) === '1') return 'gone';
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'gone';
      return 'show';
    } catch {
      return 'gone';
    }
  });

  useEffect(() => {
    if (phase === 'gone') return;
    try {
      sessionStorage.setItem(SPLASH_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }

    const exitTimer = window.setTimeout(() => setPhase('exit'), 620);
    const doneTimer = window.setTimeout(() => setPhase('gone'), 900);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [phase]);

  if (phase === 'gone') return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#0B1F17] text-white ${
        phase === 'exit' ? 'pointer-events-none animate-kb-splash-exit' : ''
      }`}
    >
      <div className="animate-kb-splash-mark flex flex-col items-center gap-3.5">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0D5C3E] shadow-[0_18px_40px_-12px_rgba(0,0,0,0.45)]">
          <svg viewBox="0 0 24 24" className="h-9 w-9 text-white" aria-hidden="true">
            <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.9" />
            <path
              d="M5.5 7.5c3.6 1.5 6.4 4.3 7.9 7.9M10.6 3.5c3.9 2.2 7.1 5.4 9.3 9.3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeDasharray="2 1.8"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div className="text-center">
          <div className="font-display text-3xl font-extrabold tracking-[-0.03em] text-white">
            Krikbuzz
          </div>
          <div className="mt-1 text-xs font-medium tracking-[0.14em] uppercase text-[#9CB8AA]">
            Live Match Centre
          </div>
        </div>
      </div>
    </div>
  );
}
