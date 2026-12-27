import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle,
  LockSimple,
  Medal,
  Trophy,
} from '@phosphor-icons/react';
import { api, ApiError } from '../lib/api';
import { getNextOpenOver, isPredictionLocked } from '../shared/cricket';
import type {
  BallRecord,
  LeaderboardEntry,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from '../shared/types';

interface PredictViewProps {
  matchId: string;
  currentInnings: number;
  maxOvers: number;
  balls: BallRecord[];
  user: PublicUser | null;
  token: string | null;
  predictions: PredictionRecord[];
  leaderboard: LeaderboardEntry[];
  onRequireAuth: () => void;
  onPredictionCreated: (prediction: PredictionRecord) => void;
  onToast: (msg: string, tone: 'success' | 'error') => void;
}

const BUCKETS: Array<{
  value: PredictionBucket;
  label: string;
  tag: string;
  hint: string;
}> = [
  { value: '0-5', label: '0-5', tag: 'Tight over', hint: 'Dot balls or a wicket' },
  { value: '6-10', label: '6-10', tag: 'Par over', hint: 'Singles with a boundary' },
  { value: '11+', label: '11+', tag: 'Big over', hint: 'Boundaries or sixes' },
];

export function PredictView({
  matchId,
  currentInnings,
  maxOvers,
  balls,
  user,
  token,
  predictions,
  leaderboard,
  onRequireAuth,
  onPredictionCreated,
  onToast,
}: PredictViewProps) {
  const nextOpen = useMemo(
    () => getNextOpenOver({ currentInnings, maxOvers, balls }),
    [currentInnings, maxOvers, balls]
  );

  const [selectedOver, setSelectedOver] = useState<number | null>(null);
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const tokenRef = useRef<string | null>(token);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const targetInnings = nextOpen?.innings ?? currentInnings;

  // Reset selectedOver whenever targetInnings advances (prevents silent jump from Inn 1 Ov 5 to Inn 2 Ov 5)
  useEffect(() => {
    setSelectedOver(null);
  }, [targetInnings]);
  const activeOver =
    selectedOver !== null &&
    !isPredictionLocked({
      targetInnings,
      targetOver: selectedOver,
      currentInnings,
      maxOvers,
      balls,
    }).locked
      ? selectedOver
      : nextOpen?.over ?? maxOvers;

  const lockState = isPredictionLocked({
    targetInnings,
    targetOver: activeOver,
    currentInnings,
    maxOvers,
    balls,
  });

  const alreadyPredicted = predictions.some(
    (p) => p.innings === targetInnings && p.over === activeOver
  );

  const currentInnLegalBalls = useMemo(
    () => balls.filter((b) => b.innings === currentInnings && b.isLegal).length,
    [balls, currentInnings]
  );
  const ballsInActiveOver = currentInnLegalBalls % 6;
  const liveOverNum = Math.min(maxOvers, Math.floor(currentInnLegalBalls / 6) + 1);
  const ballsUntilLock = 6 - ballsInActiveOver;

  const myEntry = user ? leaderboard.find((e) => e.userId === user.id) ?? null : null;
  const topThree = leaderboard.slice(0, 3);

  async function handleSubmit() {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    const reqToken = token;
    setSubmitting(true);
    try {
      const res = await api.submitPrediction(
        matchId,
        { innings: targetInnings, over: activeOver, bucket: selectedBucket },
        reqToken
      );
      if (tokenRef.current !== reqToken) return;
      onPredictionCreated(res.prediction);
      onToast(
        `Locked ${selectedBucket} runs for Innings ${targetInnings}, Over ${activeOver}.`,
        'success'
      );
    } catch (err) {
      if (tokenRef.current !== reqToken) return;
      const msg = err instanceof ApiError ? err.message : 'Could not save prediction.';
      onToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="animate-kb-view grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      {/* Sushi Micro-Prediction Order Card */}
      <section className="kb-sheet overflow-hidden lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 px-4 py-4 sm:px-5">
          <div>
            <h2 className="font-display text-lg font-extrabold tracking-[-0.02em] text-[#1C1C1C]">
              Over Predictor
            </h2>
            <p className="mt-0.5 text-xs text-[#5E636E]">
              Exact <span className="font-mono font-bold text-[#0D5C3E]">+10 pts</span>
              <span className="mx-2 text-black/20">|</span>
              Adjacent <span className="font-mono font-bold text-[#B45309]">+3 pts</span>
            </p>
          </div>
          {nextOpen ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D5C3E]">
              <span className="h-2 w-2 rounded-full bg-[#10B981] animate-kb-live-dot" aria-hidden="true" />
              Inn {targetInnings}, Ov {activeOver} open
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9A5B00]">
              <LockSimple size={13} weight="bold" aria-hidden="true" />
              All locked
            </span>
          )}
        </div>

        {/* Live Lock Progress Bar */}
        {nextOpen && targetInnings === currentInnings && (
          <div className="border-b border-black/10 bg-[#FAFAFC] px-4 py-2.5 sm:px-5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#5F6672]">
              <span>
                Ov {activeOver} locks in{' '}
                <strong className="font-mono font-bold text-[#0D5C3E]">
                  {ballsUntilLock} {ballsUntilLock === 1 ? 'ball' : 'balls'}
                </strong>
              </span>
              <span className="font-mono tabular-nums text-[#1A1D21]">
                Ov {liveOverNum}: {ballsInActiveOver}/6 bowled
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E6E8ED]">
              <div
                className="h-full w-full origin-left rounded-full bg-[#0D5C3E] transition-transform duration-300"
                style={{ transform: `scaleX(${Math.min(1, ballsInActiveOver / 6)})` }}
              />
            </div>
          </div>
        )}

        <div className="p-4 sm:p-5">
          {/* Single-row segmented over selector */}
          <div className="grid grid-cols-5 gap-1.5 rounded-xl bg-[#F4F4F6] p-1">
            {Array.from({ length: maxOvers }, (_, idx) => idx + 1).map((ov) => {
              const locked = isPredictionLocked({
                targetInnings,
                targetOver: ov,
                currentInnings,
                maxOvers,
                balls,
              }).locked;
              const hasPick = predictions.some(
                (p) => p.innings === targetInnings && p.over === ov
              );
              const isSelected = activeOver === ov;
              return (
                <button
                  key={ov}
                  type="button"
                  disabled={locked}
                  onClick={() => setSelectedOver(ov)}
                  className={`inline-flex min-h-[40px] min-w-0 items-center justify-center gap-1 rounded-[9px] px-1 font-mono text-[11px] font-bold tabular-nums transition-colors whitespace-nowrap sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] ${
                    isSelected && !locked
                      ? 'bg-[#1A1D21] text-white shadow-[0_2px_8px_rgba(16,24,32,0.2)]'
                      : locked
                      ? 'bg-black/[0.03] text-[#8A919E] cursor-not-allowed'
                      : 'text-[#3F4550] hover:bg-white'
                  }`}
                >
                  {hasPick ? (
                    <CheckCircle
                      size={11}
                      weight="fill"
                      className={`shrink-0 ${isSelected && !locked ? 'text-[#74E0A8]' : 'text-[#0D5C3E]'}`}
                    />
                  ) : locked ? (
                    <LockSimple size={11} weight="bold" className="shrink-0" />
                  ) : null}
                  <span>Ov {ov}</span>
                </button>
              );
            })}
          </div>

          {/* Tactile outcome option cards (3-col on mobile too so all options + CTA fit above the fold) */}
          <div
            role="radiogroup"
            aria-label="Run outcome buckets"
            className="mt-3.5 grid grid-cols-3 gap-2 sm:mt-4 sm:gap-2.5"
          >
            {BUCKETS.map((b) => {
              const active = selectedBucket === b.value;
              return (
                <button
                  key={b.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSelectedBucket(b.value)}
                  disabled={lockState.locked || alreadyPredicted}
                  className={`group flex flex-col justify-between rounded-xl border p-2.5 text-left transition-[background-color,border-color,transform] active:scale-[0.985] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] sm:p-4 ${
                    active
                      ? 'border-[#0D5C3E] bg-[#EAF4EF] shadow-[0_4px_14px_-6px_rgba(13,92,62,0.28)]'
                      : 'border-black/14 bg-white hover:border-black/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="font-mono text-lg font-extrabold leading-tight tracking-tight tabular-nums text-[#1C1C1C] sm:text-2xl">
                      {b.label}
                      <span className="block font-sans text-[10px] font-semibold text-[#696969] sm:ml-1 sm:inline sm:text-xs">
                        runs
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition-colors sm:h-[18px] sm:w-[18px] ${
                        active ? 'border-[#0D5C3E] bg-[#0D5C3E]' : 'border-[#CBD0DA] bg-white'
                      }`}
                    >
                      {active && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </span>
                  </div>
                  <div className="mt-2 sm:mt-3">
                    <div className="text-[11px] font-bold text-[#1C1C1C] sm:text-xs">{b.tag}</div>
                    <div className="mt-0.5 hidden text-[11px] text-[#696969] sm:block">{b.hint}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Zomato-style thumb-friendly CTA footer */}
        <div className="flex flex-col gap-2.5 border-t border-black/10 bg-[#FAFAFC] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="text-xs font-medium text-[#5E636E]">
            {alreadyPredicted
              ? `Locked for Innings ${targetInnings}, Over ${activeOver}.`
              : lockState.locked
              ? lockState.reason
              : user
              ? `Selected: ${selectedBucket} runs for Inn ${targetInnings}, Ov ${activeOver}`
              : 'Sign in to lock your over prediction.'}
          </p>
          <button
            type="button"
            disabled={submitting || (user !== null && (lockState.locked || alreadyPredicted))}
            onClick={handleSubmit}
            className="kb-btn-turf w-full sm:w-auto sm:px-6"
          >
            {!user
              ? 'Sign in to predict'
              : submitting
              ? 'Locking...'
              : alreadyPredicted
              ? 'Locked'
              : 'Lock prediction'}
          </button>
        </div>
      </section>

      {/* Right Rail: Leaderboard + Your Picks stacked for balanced 2-col desktop symmetry */}
      <div className="space-y-4 lg:col-span-5">
      <section className="kb-sheet overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-black/10 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FEF3C7] text-[#B45309]">
              <Trophy size={16} weight="fill" />
            </span>
            <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">
              Live Leaderboard
            </h3>
          </div>
          {myEntry && (
            <span className="font-mono text-xs font-bold tabular-nums text-[#0D5C3E]">
              You, Rank {myEntry.rank}
            </span>
          )}
        </div>

        {leaderboard.length === 0 ? (
          <div className="px-5 py-6 text-center text-xs text-[#696969]">
            <p className="font-semibold text-[#1C1C1C]">No predictions scored yet</p>
            <p className="mt-1">
              Standings update automatically right after the next over finishes.
              {!user ? ' Lock a pick to join.' : ''}
            </p>
            <div className="mt-3 flex items-center justify-center gap-2 text-[11px]">
              <span className="rounded-md bg-[#EFF8F3] px-2 py-1 font-bold text-[#0D5C3E]">Exact +10</span>
              <span className="rounded-md bg-[#FFFBEB] px-2 py-1 font-bold text-[#9A5B00]">Adjacent +3</span>
              <span className="rounded-md bg-[#F4F4F6] px-2 py-1 font-bold text-[#5F6672]">Miss 0</span>
            </div>
          </div>
        ) : (
          <>
            {topThree.length >= 2 && (
              <div className="grid grid-cols-3 divide-x divide-black/10 border-b border-black/10 bg-[#FAFAFC]">
                {topThree.map((entry) => {
                  const accent =
                    entry.rank === 1
                      ? 'text-[#B45309]'
                      : entry.rank === 2
                      ? 'text-[#475569]'
                      : 'text-[#9A3412]';
                  return (
                    <div key={entry.userId} className="px-3 py-3.5 text-center">
                      <div className={`inline-flex items-center gap-1 font-mono text-xs font-bold ${accent}`}>
                        <Medal size={14} weight="fill" aria-hidden="true" />
                        Rank {entry.rank}
                      </div>
                      <div className="mt-1 truncate text-xs font-bold text-[#1C1C1C]">
                        {entry.userName}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-[#0D5C3E]">
                        {entry.totalPoints} pts
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <ul className="divide-y divide-black/10 text-xs">
              {leaderboard.map((entry) => {
                const isMe = user?.id === entry.userId;
                return (
                  <li
                    key={entry.userId}
                    className={`flex items-center justify-between gap-3 px-4 py-3 sm:px-5 ${
                      isMe ? 'bg-[#EFF8F3]' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-6 font-mono font-bold tabular-nums text-[#5F6672]">
                        {String(entry.rank).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-bold text-[#1C1C1C]">
                          {entry.userName}
                          {isMe && <span className="ml-1.5 text-[#0D5C3E]">(You)</span>}
                        </div>
                        <div className="text-[11px] text-[#696969] tabular-nums">
                          {entry.correctPredictions} exact, {entry.totalPredictions} picks
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-extrabold tabular-nums text-[#1C1C1C] whitespace-nowrap">
                      {entry.totalPoints} pts
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {/* Your Picks */}
      <section className="kb-sheet overflow-hidden">
        <div className="border-b border-black/10 px-4 py-3.5 sm:px-5">
          <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">Your Picks</h3>
        </div>
        {!user ? (
          <div className="px-5 py-8 text-center text-xs text-[#696969]">
            Sign in to track your predictions and points.
          </div>
        ) : predictions.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[#696969]">
            No picks yet. Choose an open over above to play.
          </div>
        ) : (
          <ul className="divide-y divide-black/10 text-xs">
            {predictions.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs font-bold tabular-nums text-[#4A515D]">
                    Inn {p.innings} Ov {p.over}
                  </span>
                  <div>
                    <span className="font-bold text-[#1A1D21]">Picked {p.bucket} runs</span>
                    {p.actualRuns !== null && p.actualRuns !== undefined && (
                      <div className="text-[11px] text-[#5F6672]">
                        Actual: {p.actualRuns} runs ({p.actualBucket})
                      </div>
                    )}
                  </div>
                </div>
                <span
                  className={`font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                    p.pointsAwarded === 10
                      ? 'text-[#0D5C3E]'
                      : p.pointsAwarded === 3
                      ? 'text-[#9A5B00]'
                      : 'text-[#5F6672]'
                  }`}
                >
                  {p.pointsAwarded === null ? 'Pending' : `+${p.pointsAwarded} pts`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
    </div>
  );
}
