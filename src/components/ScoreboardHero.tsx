import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  Bell,
  BellRinging,
  CaretDown,
  Pause,
  Play,
  SkipForward,
  SlidersHorizontal,
} from '@phosphor-icons/react';
import { formatBallBadge, formatBallOverLabel } from '../shared/cricket';
import {
  computePartnership,
  computeProjectedScore,
  computeWinProbability,
} from '../shared/match-analytics';
import { getTeamAccent, getTeamShort } from '../shared/teams';
import type { BallRecord, MatchContext, PublicUser } from '../shared/types';
import stadiumNightImg from '../assets/images/cricket_stadium_night_1797829987798.jpg';

export type ConnectionState = 'live' | 'reconnecting' | 'offline';

interface ScoreboardHeroProps {
  context: MatchContext | null;
  connectionState: ConnectionState;
  simulatorRunning: boolean;
  loopCount: number;
  tournamentSeason?: number | null;
  recentBalls: BallRecord[];
  user: PublicUser | null;
  alertsEnabled: boolean;
  onEnableAlerts: () => void;
  onAdminAction: (action: 'step' | 'start' | 'stop' | 'reset') => void;
  adminBusy: boolean;
  paused?: boolean;
}

function ballStampClass(ball: BallRecord): string {
  if (ball.isWicket) return 'bg-[#E23744] text-white';
  if (ball.runsBatter === 6) return 'bg-[#2563EB] text-white';
  if (ball.runsBatter === 4) return 'bg-[#D97706] text-white';
  if (ball.extraType === 'wide' || ball.extraType === 'no-ball') {
    return 'bg-[#334A40] text-[#EDF3F0]';
  }
  if (ball.totalRuns === 0) return 'bg-white/10 text-[#96ACA0]';
  return 'bg-[#166534] text-[#ECFDF5]';
}

function describeBallOutcome(ball: BallRecord): string {
  const overLabel = formatBallOverLabel(ball);
  if (ball.isWicket) return `Over ${overLabel}: Wicket`;
  if (ball.extraType === 'wide') return `Over ${overLabel}: ${ball.totalRuns} wide`;
  if (ball.extraType === 'no-ball') return `Over ${overLabel}: ${ball.totalRuns} no ball`;
  if (ball.totalRuns === 0) return `Over ${overLabel}: Dot ball`;
  return `Over ${overLabel}: ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}`;
}

export function ScoreboardHero({
  context,
  connectionState,
  simulatorRunning,
  loopCount,
  tournamentSeason,
  recentBalls,
  user,
  alertsEnabled,
  onEnableAlerts,
  onAdminAction,
  adminBusy,
  paused = false,
}: ScoreboardHeroProps) {
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [recentScrolledLeft, setRecentScrolledLeft] = useState(false);
  const adminMenuRef = useRef<HTMLDivElement | null>(null);
  const recentScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!adminMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (adminMenuRef.current && !adminMenuRef.current.contains(e.target as Node)) {
        setAdminMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAdminMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [adminMenuOpen]);

  const latestBall = recentBalls.length > 0 ? recentBalls[recentBalls.length - 1] : null;
  const scoreboard = context?.scoreboard ?? latestBall?.scoreboard;
  const currentInnBalls = scoreboard
    ? recentBalls.filter((b) => b.innings === scoreboard.innings)
    : recentBalls;
  const latestBallSeq = currentInnBalls.length > 0 ? currentInnBalls[currentInnBalls.length - 1].seq : 0;
  const partnership = scoreboard ? computePartnership(recentBalls, scoreboard.innings) : null;
  const projectedScore = scoreboard
    ? computeProjectedScore(scoreboard, context?.maxOvers ?? 5)
    : null;
  const winProb =
    context && scoreboard
      ? computeWinProbability({
          scoreboard,
          status: context.status,
          teamA: context.teamA,
          teamB: context.teamB,
        })
      : null;

  // Always keep the Recent deliveries strip pinned to the latest ball (instant on mount, smooth for new balls)
  const didMountScrollRef = useRef(false);
  useEffect(() => {
    if (paused) return;
    const el = recentScrollRef.current;
    if (!el) return;
    const raf = window.requestAnimationFrame(() => {
      const behavior: ScrollBehavior = didMountScrollRef.current && latestBallSeq > 4 ? 'smooth' : 'auto';
      didMountScrollRef.current = true;
      el.scrollTo({ left: el.scrollWidth, behavior });
      setRecentScrolledLeft(el.scrollLeft > 4);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [currentInnBalls.length, latestBallSeq, scoreboard?.innings, paused]);

  const isConnected = connectionState === 'live';
  const matchCompleted = context?.status === 'completed';
  const matchBreak = context?.status === 'innings_break';

  const statusBadge = !isConnected
    ? connectionState === 'reconnecting'
      ? { label: 'SYNC', bg: 'bg-[#F59E0B] text-[#1C1C1C]', dot: false }
      : { label: 'OFFLINE', bg: 'bg-white/15 text-white', dot: false }
    : matchCompleted
    ? { label: 'RESULT', bg: 'bg-white/18 text-white', dot: false }
    : matchBreak
    ? { label: 'BREAK', bg: 'bg-[#F59E0B] text-[#1C1C1C]', dot: false }
    : { label: 'LIVE', bg: 'bg-[#E23744] text-white', dot: true };

  // Extract concise stage label (e.g. "Semi-Final 1") without duplicating team names
  const rawTitle = (context?.title ?? 'Champions T5 Cup Live').replace(/\s*[—–]\s*/g, ' ');
  const stageLabel = rawTitle.includes(':') ? rawTitle.split(':')[0].trim() : rawTitle;
  const oversCount = context?.maxOvers ?? 5;
  const formatText = `${oversCount}-over T${oversCount}`;
  const seasonText = tournamentSeason ? `Season ${tournamentSeason}` : `Match ${loopCount}`;

  return (
    <section
      aria-label="Live Match Scoreboard"
      className="relative isolate overflow-hidden rounded-[20px] bg-[#0B1F17] text-white shadow-[0_8px_24px_-16px_rgba(11,31,23,0.45)]"
    >
      {/* Atmospheric night stadium backdrop */}
      <img
        src={stadiumNightImg}
        alt=""
        aria-hidden="true"
        loading="eager"
        decoding="sync"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-[0.36]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B1F17]/95 via-[#0B1F17]/78 to-[#0B1F17]/52"
      />

      <div className="relative z-10 p-4 sm:px-7 sm:py-5">
        {/* Top rail: accurate status + stage/season + controls */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-[0.06em] ${statusBadge.bg}`}
            >
              {statusBadge.dot && (
                <span
                  className={`h-1.5 w-1.5 rounded-full bg-white ${!paused ? 'animate-kb-live-dot' : ''}`}
                  aria-hidden="true"
                />
              )}
              {statusBadge.label}
            </span>
            <span className="font-semibold text-[#E2ECE7] whitespace-nowrap">
              {stageLabel}
            </span>
            <span className="text-white/30" aria-hidden="true">·</span>
            <span className="font-mono text-[11px] tabular-nums text-[#A8BBB1] whitespace-nowrap">
              {seasonText}
            </span>
            <span className="hidden text-white/30 sm:inline" aria-hidden="true">·</span>
            <span className="hidden font-mono text-[11px] tabular-nums text-[#A2B6AC] whitespace-nowrap sm:inline">
              {formatText}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {user?.role === 'admin' && (
              <div className="relative" ref={adminMenuRef}>
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={adminMenuOpen}
                  aria-label="Match controls"
                  onClick={() => setAdminMenuOpen((prev) => !prev)}
                  className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 text-[11px] font-semibold text-white transition-[background-color,border-color,transform] hover:bg-white/18 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7CD4A6] whitespace-nowrap"
                >
                  <SlidersHorizontal size={14} weight="bold" />
                  <span className="hidden sm:inline">Controls</span>
                  <CaretDown
                    size={11}
                    weight="bold"
                    className={`transition-transform ${adminMenuOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {adminMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Admin simulation controls"
                    className="kb-menu absolute right-0 top-full z-30 mt-2 w-48 p-1.5 text-[#1C1C1C]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      disabled={adminBusy}
                      onClick={() => {
                        setAdminMenuOpen(false);
                        onAdminAction('step');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-[#F4F4F6] disabled:opacity-45"
                    >
                      <SkipForward size={15} weight="fill" className="text-[#0D5C3E]" />
                      Bowl next ball
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={adminBusy}
                      onClick={() => {
                        setAdminMenuOpen(false);
                        onAdminAction(simulatorRunning ? 'stop' : 'start');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-[#F4F4F6] disabled:opacity-45"
                    >
                      {simulatorRunning ? (
                        <>
                          <Pause size={15} weight="fill" className="text-[#B45309]" />
                          Pause match
                        </>
                      ) : (
                        <>
                          <Play size={15} weight="fill" className="text-[#0D5C3E]" />
                          Resume match
                        </>
                      )}
                    </button>
                    <div className="my-1 h-px bg-[#ECECEF]" />
                    <button
                      type="button"
                      role="menuitem"
                      disabled={adminBusy}
                      onClick={() => {
                        setAdminMenuOpen(false);
                        onAdminAction('reset');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#E23744] hover:bg-[#FFF1F2] disabled:opacity-45"
                    >
                      <ArrowCounterClockwise size={15} weight="bold" />
                      Reset match
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Wicket alerts toggle */}
            <button
              type="button"
              onClick={onEnableAlerts}
              aria-label={alertsEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
              aria-pressed={alertsEnabled}
              title={alertsEnabled ? 'Wicket alerts on' : 'Enable wicket alerts'}
              className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition-[background-color,border-color,transform] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7CD4A6] ${
                alertsEnabled
                  ? 'border-[#7CD4A6]/50 bg-[#0D5C3E] text-white'
                  : 'border-white/22 bg-white/10 text-white hover:bg-white/18'
              }`}
            >
              {alertsEnabled ? (
                <BellRinging size={15} weight="fill" />
              ) : (
                <Bell size={15} weight="regular" />
              )}
              <span className="hidden sm:inline">{alertsEnabled ? 'Alerts on' : 'Alerts'}</span>
            </button>
          </div>
        </div>

        {/* Dedicated Full-Name Matchup Line */}
        {context && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-extrabold tracking-[-0.01em] text-white sm:text-[15px]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/30"
                style={{ backgroundColor: getTeamAccent(context.teamA) }}
                aria-hidden="true"
              />
              {context.teamA}
              {scoreboard?.innings === 2 && context.innings1Score && (
                <span className="font-mono text-xs font-semibold tabular-nums text-[#A8BBB1]">
                  {context.innings1Score.runs}/{context.innings1Score.wickets}
                </span>
              )}
            </span>
            <span className="text-[11px] font-semibold tracking-wide text-[#A8BBB1]">
              vs
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/30"
                style={{ backgroundColor: getTeamAccent(context.teamB) }}
                aria-hidden="true"
              />
              {context.teamB}
            </span>
          </div>
        )}

        {/* Monumental Live Score + Active Crease */}
        <div className="mt-2.5 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center lg:gap-10">
          <div className="lg:col-span-7">
            {scoreboard ? (
              <>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h1 className="font-display text-3xl font-extrabold leading-none tracking-[-0.03em] text-white sm:text-5xl">
                    {scoreboard.battingTeam}
                  </h1>
                  <span
                    aria-live={paused ? 'off' : 'polite'}
                    key={paused ? 'paused' : `${scoreboard.runs}-${scoreboard.wickets}`}
                    className={`${paused ? '' : 'animate-kb-score '}inline-block origin-left font-display text-3xl font-extrabold leading-none tracking-[-0.025em] tabular-nums text-[#74E0A8] sm:text-5xl`}
                  >
                    {scoreboard.runs}/{scoreboard.wickets}
                  </span>
                  <span className="font-mono text-sm tabular-nums text-[#C2D1C9] sm:text-lg">
                    ({scoreboard.overs})
                  </span>
                </div>

                {/* Clean metric chips — separators hide on narrow screens so wrapped lines never show leading or trailing dots */}
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#C7D4CD]">
                  <span className="font-mono tabular-nums">
                    CRR <strong className="font-bold text-white">{scoreboard.runRate.toFixed(2)}</strong>
                  </span>
                  {scoreboard.target !== null && (
                    <span className="inline-flex items-center gap-3 font-mono tabular-nums">
                      <span className="hidden text-white/25 sm:inline" aria-hidden="true">·</span>
                      <span>
                        Target <strong className="font-bold text-white">{scoreboard.target}</strong>
                      </span>
                    </span>
                  )}
                  {scoreboard.requiredRunRate !== null && context?.status !== 'completed' && (
                    <span
                      title="Required Run Rate (runs per over)"
                      className="inline-flex items-center gap-3 font-mono tabular-nums"
                    >
                      <span className="hidden text-white/25 sm:inline" aria-hidden="true">·</span>
                      <span>
                        RRR{' '}
                        <strong className="font-bold text-[#FCD34D]">
                          {scoreboard.requiredRunRate.toFixed(2)}
                        </strong>
                      </span>
                    </span>
                  )}
                  {projectedScore !== null && context?.status !== 'completed' && (
                    <span
                      title="Projected total at the current run rate"
                      className="inline-flex items-center gap-3 font-mono tabular-nums"
                    >
                      <span className="hidden text-white/25 sm:inline" aria-hidden="true">·</span>
                      <span>
                        Proj <strong className="font-bold text-white">{projectedScore}</strong>
                      </span>
                    </span>
                  )}
                  {partnership !== null && partnership.balls > 0 && (
                    <span
                      title={`Current partnership for wicket ${partnership.wicketNumber}`}
                      className="inline-flex items-center gap-3 font-mono tabular-nums"
                    >
                      <span className="hidden text-white/25 sm:inline" aria-hidden="true">·</span>
                      <span>
                        P&apos;ship{' '}
                        <strong className="font-bold text-[#74E0A8]">
                          {partnership.runs}({partnership.balls})
                        </strong>
                      </span>
                    </span>
                  )}
                </div>

                {context?.resultText && (
                  <p className="mt-3.5 inline-flex flex-wrap items-center rounded-lg bg-[#FCD34D]/12 px-2.5 py-1 text-xs font-semibold text-[#FCD34D] ring-1 ring-[#FCD34D]/25 sm:text-[13px]">
                    {context.resultText.replace(/\.$/, '')}
                    {context.status === 'completed' ? ' · Next match starting soon' : ''}
                  </p>
                )}
                {!context?.resultText && context?.status === 'completed' && (
                  <p className="mt-3.5 inline-flex flex-wrap items-center rounded-lg bg-[#FCD34D]/12 px-2.5 py-1 text-xs font-semibold text-[#FCD34D] ring-1 ring-[#FCD34D]/25 sm:text-[13px]">
                    Match finished · Next match starting soon
                  </p>
                )}
              </>
            ) : (
              <div className="space-y-3 py-1" aria-label="Loading scoreboard">
                <div className="h-12 w-60 animate-pulse rounded-xl bg-white/10" />
                <div className="h-4 w-44 animate-pulse rounded-lg bg-white/10" />
              </div>
            )}
          </div>

          {/* Active Crease panel */}
          <div className="grid grid-cols-2 gap-4 rounded-xl bg-[#0D2B1F]/90 px-4 py-3.5 text-xs ring-1 ring-white/10 lg:col-span-5">
            <div className="space-y-1.5 min-w-0">
              <div className="text-[11px] font-semibold tracking-wide text-[#A8BBB1]">
                Batting
              </div>
              {context?.currentStriker ? (
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[13px] font-bold text-white">
                    {context.currentStriker.name}*
                  </span>
                  <span className="whitespace-nowrap font-mono tabular-nums text-[#74E0A8]">
                    {context.currentStriker.runs}({context.currentStriker.ballsFaced})
                  </span>
                </div>
              ) : (
                <div className="h-4 w-24 animate-pulse rounded bg-white/10" />
              )}
              {context?.currentNonStriker && (
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[12px] text-[#C7D4CD]">
                    {context.currentNonStriker.name}
                  </span>
                  <span className="whitespace-nowrap font-mono tabular-nums text-[#B4C6BC]">
                    {context.currentNonStriker.runs}({context.currentNonStriker.ballsFaced})
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1.5 border-l border-white/10 pl-4 min-w-0">
              <div className="text-[11px] font-semibold tracking-wide text-[#A8BBB1]">
                Bowling
              </div>
              {context?.currentBowler ? (
                <>
                  <div className="truncate text-[13px] font-bold text-white">
                    {context.currentBowler.name}
                  </div>
                  <div className="font-mono tabular-nums text-[#D2DDD7]">
                    {context.currentBowler.wickets}/{context.currentBowler.runsConceded}{' '}
                    <span className="text-[#B4C6BC]">({context.currentBowler.overs})</span>
                  </div>
                </>
              ) : (
                <div className="h-4 w-24 animate-pulse rounded bg-white/10" />
              )}
            </div>
          </div>
        </div>

        {/* Auto-scrolling Recent deliveries strip + compact Win Probability */}
        <div className="mt-4 flex items-center gap-2.5 border-t border-white/15 pt-3">
          <span className="shrink-0 text-[11px] font-semibold text-[#A8BBB1] whitespace-nowrap">
            Recent
          </span>
          <div className="relative min-w-0 flex-1">
            {recentScrolledLeft && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 z-10 w-4 bg-gradient-to-r from-[#0C2119] to-transparent"
              />
            )}
            <div
              ref={recentScrollRef}
              onScroll={(e) => setRecentScrolledLeft(e.currentTarget.scrollLeft > 4)}
              className="flex items-center gap-1.5 overflow-x-auto py-0.5 pl-0.5 pr-1 scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {currentInnBalls.length === 0 ? (
                <span className="text-xs text-[#A8BBB1]">Waiting for first delivery...</span>
              ) : (
                (() => {
                  const latestOver = currentInnBalls[currentInnBalls.length - 1].over;
                  const visibleBalls = currentInnBalls.filter((b) => b.over >= Math.max(1, latestOver - 2));
                  return visibleBalls.map((ball, idx, arr) => {
                  const isLatest = idx === arr.length - 1;
                  const prev = idx > 0 ? arr[idx - 1] : null;
                  const isNewOver = prev !== null && prev.over !== ball.over;
                  const hideOnNarrow = ball.over < Math.max(1, latestOver - 1);
                  const prevHiddenOnNarrow = prev !== null && prev.over < Math.max(1, latestOver - 1);
                  return (
                    <React.Fragment key={ball.seq}>
                      {isNewOver && (
                        <span
                          aria-hidden="true"
                          className={`mx-0.5 h-5 w-px shrink-0 rounded-full bg-white/25 ${
                            hideOnNarrow || prevHiddenOnNarrow ? 'hidden sm:inline-block' : ''
                          }`}
                        />
                      )}
                      <span
                        aria-label={describeBallOutcome(ball)}
                        title={`Over ${formatBallOverLabel(ball)}: ${ball.commentary}`}
                        className={`h-7 min-w-[28px] shrink-0 items-center justify-center rounded-lg px-1.5 font-mono text-[11px] font-bold tabular-nums ${ballStampClass(ball)} ${
                          hideOnNarrow ? 'hidden sm:inline-flex' : 'inline-flex'
                        } ${
                          isLatest && !paused ? 'animate-kb-ball ring-[1.5px] ring-white/80' : isLatest ? 'ring-[1.5px] ring-white/80' : ''
                        }`}
                      >
                        {formatBallBadge(ball)}
                      </span>
                    </React.Fragment>
                  );
                  });
                })()
              )}
            </div>
          </div>

          {winProb && context && (
            <div
              className="hidden shrink-0 items-center gap-2.5 border-l border-white/15 pl-3.5 md:flex"
              aria-label={`Win probability: ${context.teamA} ${winProb.teamAPct} percent, ${context.teamB} ${winProb.teamBPct} percent`}
            >
              <span className="text-[11px] font-bold tabular-nums text-[#E2ECE7]">
                {getTeamShort(context.teamA)} {winProb.teamAPct}%
              </span>
              <div
                className="h-2 w-24 overflow-hidden rounded-full ring-1 ring-white/10"
                style={{ backgroundColor: getTeamAccent(context.teamB) }}
              >
                <div
                  className="h-full w-full origin-left transition-transform duration-300"
                  style={{
                    transform: `scaleX(${Math.max(0, Math.min(1, winProb.teamAPct / 100))})`,
                    backgroundColor: getTeamAccent(context.teamA),
                  }}
                />
              </div>
              <span className="text-[11px] font-bold tabular-nums text-[#E2ECE7]">
                {winProb.teamBPct}% {getTeamShort(context.teamB)}
              </span>
            </div>
          )}

          {user?.role === 'admin' && (
            <span className="shrink-0 font-mono text-[10px] font-semibold text-[#A8BBB1]">
              {simulatorRunning ? 'Auto' : 'Paused'}
            </span>
          )}
        </div>

        {/* Compact Mobile Win Probability Bar (visible on narrow screens during 2nd innings chase) */}
        {winProb && context && (
          <div
            className="mt-2.5 flex items-center gap-2.5 border-t border-white/15 pt-2.5 md:hidden"
            aria-label={`Win probability: ${context.teamA} ${winProb.teamAPct} percent, ${context.teamB} ${winProb.teamBPct} percent`}
          >
            <span className="shrink-0 text-[11px] font-bold tabular-nums text-[#E2ECE7]">
              {getTeamShort(context.teamA)} {winProb.teamAPct}%
            </span>
            <div
              className="h-2 min-w-0 flex-1 overflow-hidden rounded-full ring-1 ring-white/10"
              style={{ backgroundColor: getTeamAccent(context.teamB) }}
            >
              <div
                className="h-full w-full origin-left transition-transform duration-300"
                style={{
                  transform: `scaleX(${Math.max(0, Math.min(1, winProb.teamAPct / 100))})`,
                  backgroundColor: getTeamAccent(context.teamA),
                }}
              />
            </div>
            <span className="shrink-0 text-[11px] font-bold tabular-nums text-[#E2ECE7]">
              {winProb.teamBPct}% {getTeamShort(context.teamB)}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
