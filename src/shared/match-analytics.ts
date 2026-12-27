import { calculateRunRate } from './cricket';
import type { BallRecord, MatchStatus, ScoreboardSnapshot } from './types';

export interface PartnershipSummary {
  runs: number;
  balls: number;
  runRate: number;
  wicketNumber: number;
}

export function computePartnership(balls: BallRecord[], innings: number): PartnershipSummary | null {
  const innBalls = [...balls]
    .filter((b) => b.innings === innings)
    .sort((a, b) => a.seq - b.seq);
  if (innBalls.length === 0) return null;

  let runs = 0;
  let legalOrNoBallCount = 0;
  let wickets = 0;
  for (const ball of innBalls) {
    if (ball.isWicket) {
      wickets += 1;
      runs = 0;
      legalOrNoBallCount = 0;
      continue;
    }
    runs += ball.totalRuns;
    if (ball.extraType !== 'wide') {
      legalOrNoBallCount += 1;
    }
  }
  return {
    runs,
    balls: legalOrNoBallCount,
    runRate: calculateRunRate(runs, legalOrNoBallCount),
    wicketNumber: wickets + 1,
  };
}

export function computeProjectedScore(
  scoreboard: Pick<ScoreboardSnapshot, 'innings' | 'runs' | 'legalBalls' | 'runRate'>,
  maxOvers: number
): number | null {
  if (scoreboard.innings !== 1 || scoreboard.legalBalls < 3) return null;
  if (scoreboard.legalBalls >= maxOvers * 6) return scoreboard.runs;
  return Math.max(scoreboard.runs, Math.round(scoreboard.runRate * maxOvers));
}

export function computeWinProbability(params: {
  scoreboard: Pick<
    ScoreboardSnapshot,
    | 'innings'
    | 'runs'
    | 'wickets'
    | 'legalBalls'
    | 'target'
    | 'runsNeeded'
    | 'ballsRemaining'
    | 'runRate'
    | 'requiredRunRate'
  >;
  status: MatchStatus;
  teamA: string;
  teamB: string;
}): { teamAPct: number; teamBPct: number } | null {
  const { scoreboard, status } = params;
  if (scoreboard.innings !== 2 || scoreboard.target === null) return null;

  if (scoreboard.runs >= scoreboard.target) {
    return { teamAPct: 0, teamBPct: 100 };
  }
  if (status === 'completed' || (scoreboard.ballsRemaining ?? 0) === 0 || scoreboard.wickets >= 10) {
    if (scoreboard.runs === scoreboard.target - 1) {
      return { teamAPct: 50, teamBPct: 50 };
    }
    return { teamAPct: 100, teamBPct: 0 };
  }

  const ballsLeft = Math.max(1, scoreboard.ballsRemaining ?? 1);
  const runsNeeded = Math.max(0, scoreboard.runsNeeded ?? 0);
  const wicketsInHand = Math.max(0, 10 - scoreboard.wickets);
  const rrr = runsNeeded / (ballsLeft / 6);
  // T5-calibrated par run rate (~8.5–9.5 rpo with bounded wicket elasticity so early low-target chases stay realistic)
  const effectiveWickets = Math.min(wicketsInHand, 8);
  const parRrr = 8.4 + (effectiveWickets - 6) * 0.45;
  const advantage = (parRrr - rrr) * 0.32 + (effectiveWickets - 6) * 0.16;
  const rawTeamB = 100 / (1 + Math.exp(-advantage));
  const teamBPct = Math.max(3, Math.min(97, Math.round(rawTeamB)));
  return { teamAPct: 100 - teamBPct, teamBPct };
}
