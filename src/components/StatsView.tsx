import React, { useMemo, useState } from 'react';
import {
  ChartBar,
  Crown,
  Flame,
  Lightning,
  Medal,
  Target,
  TrendUp,
  Trophy,
} from '@phosphor-icons/react';
import { computeProjectedScore, computeWinProbability } from '../shared/match-analytics';
import { getTeamAccent, getTeamShort } from '../shared/teams';
import { computeTournamentLeaders, type TournamentState } from '../shared/tournament';
import type { BallRecord, MatchContext } from '../shared/types';

interface StatsViewProps {
  context?: MatchContext | null;
  allBalls: BallRecord[];
  teamA?: string;
  teamB?: string;
  tournament?: TournamentState | null;
}

type ScopeMode = 'season' | 'match';
type BatSortKey = 'runs' | 'hs' | 'fours' | 'sixes' | 'sr' | 'avg';
type BowlSortKey = 'wickets' | 'economy' | 'best';

function teamShort(team: string): string {
  return getTeamShort(team);
}

function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}

export function StatsView({
  context = null,
  allBalls,
  teamA = 'India',
  teamB = 'Australia',
  tournament = null,
}: StatsViewProps) {
  const [scope, setScope] = useState<ScopeMode>('season');
  const [batSort, setBatSort] = useState<BatSortKey>('runs');
  const [bowlSort, setBowlSort] = useState<BowlSortKey>('wickets');

  const summary = useMemo(
    () =>
      computeTournamentLeaders({
        tournament,
        liveBalls: allBalls,
        liveTeamA: teamA,
        liveTeamB: teamB,
        scope,
      }),
    [tournament, allBalls, teamA, teamB, scope]
  );

  const sortedBatters = useMemo(() => {
    const list = [...summary.batters];
    return list.sort((a, b) => {
      if (batSort === 'hs') {
        return (
          b.highestScore - a.highestScore ||
          Number(b.highestNotOut) - Number(a.highestNotOut) ||
          b.runs - a.runs
        );
      }
      if (batSort === 'fours') return b.fours - a.fours || b.runs - a.runs;
      if (batSort === 'sixes') return b.sixes - a.sixes || b.runs - a.runs;
      if (batSort === 'sr') return b.strikeRate - a.strikeRate || b.runs - a.runs;
      if (batSort === 'avg') return (b.average ?? -1) - (a.average ?? -1) || b.runs - a.runs;
      return b.runs - a.runs || b.strikeRate - a.strikeRate;
    });
  }, [summary.batters, batSort]);

  const sortedBowlers = useMemo(() => {
    const list = [...summary.bowlers];
    return list.sort((a, b) => {
      if (bowlSort === 'economy') {
        return (a.economy ?? 99) - (b.economy ?? 99) || b.wickets - a.wickets;
      }
      if (bowlSort === 'best') {
        if (b.bestWickets !== a.bestWickets) return b.bestWickets - a.bestWickets;
        return a.bestRuns - b.bestRuns || b.wickets - a.wickets;
      }
      return (
        b.wickets - a.wickets ||
        (a.economy ?? 99) - (b.economy ?? 99) ||
        a.runsConceded - b.runsConceded
      );
    });
  }, [summary.bowlers, bowlSort]);

  const leaderCards = [
    {
      label: 'Highest Score',
      icon: Trophy,
      accent: 'text-[#0D5C3E] bg-[#EFF8F3]',
      player: summary.highestScore ? summary.highestScore.name : 'Waiting',
      team: summary.highestScore ? teamShort(summary.highestScore.team) : '',
      value: summary.highestScore
        ? `${summary.highestScore.hsLabel} (${summary.highestScore.matches} ${pluralize(summary.highestScore.matches, 'match', 'matches')})`
        : '0',
    },
    {
      label: 'Most Sixes',
      icon: Lightning,
      accent: 'text-[#2563EB] bg-[#EFF6FF]',
      player: summary.mostSixes ? summary.mostSixes.name : 'None yet',
      team: summary.mostSixes ? teamShort(summary.mostSixes.team) : '',
      value: summary.mostSixes
        ? `${summary.mostSixes.sixes} ${pluralize(summary.mostSixes.sixes, 'six', 'sixes')}`
        : '0',
    },
    {
      label: 'Most Fours',
      icon: Flame,
      accent: 'text-[#B45309] bg-[#FEF3C7]',
      player: summary.mostFours ? summary.mostFours.name : 'None yet',
      team: summary.mostFours ? teamShort(summary.mostFours.team) : '',
      value: summary.mostFours
        ? `${summary.mostFours.fours} ${pluralize(summary.mostFours.fours, 'four', 'fours')}`
        : '0',
    },
    {
      label: 'Best Strike Rate',
      icon: ChartBar,
      accent: 'text-[#0D5C3E] bg-[#EFF8F3]',
      player: summary.bestStrikeRate ? summary.bestStrikeRate.name : 'Min 4 balls',
      team: summary.bestStrikeRate ? teamShort(summary.bestStrikeRate.team) : '',
      value: summary.bestStrikeRate
        ? `${summary.bestStrikeRate.strikeRate.toFixed(1)} (${summary.bestStrikeRate.runs} off ${summary.bestStrikeRate.ballsFaced}b)`
        : 'TBD',
    },
    {
      label: 'Best Economy',
      icon: Target,
      accent: 'text-[#3F434A] bg-[#F4F4F6]',
      player: summary.bestEconomy ? summary.bestEconomy.name : 'Min 1.0 ov',
      team: summary.bestEconomy ? teamShort(summary.bestEconomy.team) : '',
      value:
        summary.bestEconomy && summary.bestEconomy.economy !== null
          ? `${summary.bestEconomy.economy.toFixed(2)}/ov (${summary.bestEconomy.overs} ov)`
          : 'TBD',
    },
    {
      label: 'Best Figures',
      icon: Medal,
      accent: 'text-[#E23744] bg-[#FFF1F2]',
      player: summary.bestFigures ? summary.bestFigures.name : 'Waiting',
      team: summary.bestFigures ? teamShort(summary.bestFigures.team) : '',
      value: summary.bestFigures ? summary.bestFigures.bestLabel : '0/0',
    },
  ];

  const scoreboard = context?.scoreboard ?? null;
  const winProb =
    scoreboard && context
      ? computeWinProbability({
          scoreboard,
          status: context.status,
          teamA: context.teamA,
          teamB: context.teamB,
        })
      : null;
  const projectedScore =
    scoreboard && context
      ? computeProjectedScore(scoreboard, context.maxOvers)
      : null;

  const seasonLabel = tournament ? `Season ${tournament.season}` : 'Current Season';

  return (
    <div className="animate-kb-view space-y-4">
      {/* Header and Season vs Match Toggle */}
      <section className="kb-sheet flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <div className="min-w-0">
          <h2 className="font-display text-base font-extrabold text-[#1C1C1C]">
            {tournament ? `${tournament.name} Stats` : 'Tournament Stats'}
          </h2>
          <p className="mt-0.5 text-xs text-[#5E636E]">
            {scope === 'season'
              ? `${seasonLabel} cumulative leaders across ${summary.matchesCount} ${pluralize(summary.matchesCount, 'match', 'matches')}`
              : `${teamA} vs ${teamB} current match leaders`}
          </p>
        </div>

        <div
          className="inline-flex rounded-xl border border-black/10 bg-[#EAEAEF] p-1"
          role="tablist"
          aria-label="Stats scope"
        >
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'season'}
            onClick={() => setScope('season')}
            className={`min-h-[34px] rounded-[9px] px-3 text-[11px] font-bold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] ${
              scope === 'season'
                ? 'bg-[#0B1F17] text-white shadow-[0_2px_6px_rgba(11,31,23,0.2)]'
                : 'text-[#5E636E] hover:text-[#1C1C1C]'
            }`}
          >
            Season Stats
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'match'}
            onClick={() => setScope('match')}
            className={`min-h-[34px] rounded-[9px] px-3 text-[11px] font-bold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] ${
              scope === 'match'
                ? 'bg-[#0B1F17] text-white shadow-[0_2px_6px_rgba(11,31,23,0.2)]'
                : 'text-[#5E636E] hover:text-[#1C1C1C]'
            }`}
          >
            This Match
          </button>
        </div>
      </section>

      {/* Orange Cap and Purple Cap Hero Cards */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Cap holders">
        {/* Orange Cap */}
        <div className="kb-sheet overflow-hidden border-[#F59E0B]/30 bg-gradient-to-br from-[#FFFBEB] via-white to-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#B45309]">
              <Crown size={15} weight="fill" aria-hidden="true" />
              Orange Cap
            </span>
            <span className="rounded-lg bg-[#FEF3C7] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#92400E]">
              Most Runs
            </span>
          </div>

          {summary.orangeCap ? (
            <>
              <div className="mt-3 flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-display text-lg font-extrabold text-[#1C1C1C]">
                    {summary.orangeCap.name}
                  </div>
                  <div className="font-mono text-[11px] font-semibold text-[#696969]">
                    {summary.orangeCap.team} ({teamShort(summary.orangeCap.team)})
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-3xl font-extrabold leading-none tabular-nums text-[#B45309]">
                    {summary.orangeCap.runs}
                  </div>
                  <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#696969]">
                    {pluralize(summary.orangeCap.runs, 'Run', 'Runs')}
                  </div>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-5 gap-1.5 border-t border-black/10 pt-3 text-center font-mono">
                <div>
                  <div className="text-[10px] text-[#696969]">M</div>
                  <div className="text-xs font-bold tabular-nums text-[#1C1C1C]">
                    {summary.orangeCap.matches}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#696969]">HS</div>
                  <div className="text-xs font-bold tabular-nums text-[#1C1C1C]">
                    {summary.orangeCap.hsLabel}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#696969]">SR</div>
                  <div className="text-xs font-bold tabular-nums text-[#1C1C1C]">
                    {summary.orangeCap.strikeRate.toFixed(1)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#696969]">4s</div>
                  <div className="text-xs font-bold tabular-nums text-[#B45309]">
                    {summary.orangeCap.fours}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#696969]">6s</div>
                  <div className="text-xs font-bold tabular-nums text-[#2563EB]">
                    {summary.orangeCap.sixes}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <p className="mt-4 text-xs text-[#696969]">
              Waiting for the first runs to crown the Orange Cap leader.
            </p>
          )}
        </div>

        {/* Purple Cap */}
        <div className="kb-sheet overflow-hidden border-[#8B5CF6]/30 bg-gradient-to-br from-[#F5F3FF] via-white to-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
              <Crown size={15} weight="fill" aria-hidden="true" />
              Purple Cap
            </span>
            <span className="rounded-lg bg-[#EDE9FE] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#5B21B6]">
              Most Wickets
            </span>
          </div>

          {summary.purpleCap ? (
            <>
              <div className="mt-3 flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-display text-lg font-extrabold text-[#1C1C1C]">
                    {summary.purpleCap.name}
                  </div>
                  <div className="font-mono text-[11px] font-semibold text-[#696969]">
                    {summary.purpleCap.team} ({teamShort(summary.purpleCap.team)})
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-3xl font-extrabold leading-none tabular-nums text-[#6D28D9]">
                    {summary.purpleCap.wickets}
                  </div>
                  <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#696969]">
                    {pluralize(summary.purpleCap.wickets, 'Wicket', 'Wickets')}
                  </div>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-4 gap-1.5 border-t border-black/10 pt-3 text-center font-mono">
                <div>
                  <div className="text-[10px] text-[#696969]">M</div>
                  <div className="text-xs font-bold tabular-nums text-[#1C1C1C]">
                    {summary.purpleCap.matches}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#696969]">Best</div>
                  <div className="text-xs font-bold tabular-nums text-[#6D28D9]">
                    {summary.purpleCap.bestLabel}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#696969]">Econ</div>
                  <div className="text-xs font-bold tabular-nums text-[#1C1C1C]">
                    {summary.purpleCap.economy === null ? '-' : summary.purpleCap.economy.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#696969]">O</div>
                  <div className="text-xs font-bold tabular-nums text-[#1C1C1C]">
                    {summary.purpleCap.overs}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <p className="mt-4 text-xs text-[#696969]">
              Waiting for the first wicket to crown the Purple Cap leader.
            </p>
          )}
        </div>
      </section>

      {/* Individual Leader Record Cards */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {leaderCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="kb-sheet flex flex-col justify-between p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#696969]">
                  {card.label}
                </span>
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${card.accent}`}
                >
                  <Icon size={13} weight="bold" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-2.5">
                <div className="truncate text-[13px] font-extrabold text-[#1C1C1C]">
                  {card.player}
                  {card.team && (
                    <span className="ml-1.5 font-mono text-[10px] font-semibold text-[#696969]">
                      {card.team}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[#0D5C3E]">
                  {card.value}
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Sortable Batting Leaderboard */}
      <section className="kb-sheet overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/12 px-4 py-3.5 sm:px-5">
          <div>
            <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">
              {scope === 'season' ? 'Season Batting Leaders' : 'Match Batting Leaders'}
            </h3>
            <p className="text-[11px] text-[#696969]">
              {scope === 'season'
                ? 'Combined runs, highest score, and boundaries per player'
                : 'Live batter stats for the active match'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Sort batters">
            {(
              [
                { key: 'runs', label: 'Runs' },
                { key: 'hs', label: 'HS' },
                { key: 'fours', label: '4s' },
                { key: 'sixes', label: '6s' },
                { key: 'sr', label: 'SR' },
                { key: 'avg', label: 'Avg' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={batSort === opt.key}
                onClick={() => setBatSort(opt.key)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors whitespace-nowrap ${
                  batSort === opt.key
                    ? 'bg-[#0B1F17] text-white'
                    : 'bg-[#F4F4F6] text-[#5E636E] hover:text-[#1C1C1C]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="bg-[#F8F8FA] text-[10px] font-bold uppercase tracking-wider text-[#696969]">
                <th className="px-4 py-2.5 sm:px-5">Batter</th>
                <th className="px-2 py-2.5 text-right">M</th>
                <th className="px-2 py-2.5 text-right">R</th>
                <th className="px-2 py-2.5 text-right">HS</th>
                <th className="px-2 py-2.5 text-right">Avg</th>
                <th className="px-2 py-2.5 text-right">SR</th>
                <th className="px-2 py-2.5 text-right">4s</th>
                <th className="px-4 py-2.5 text-right sm:px-5">6s</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10">
              {sortedBatters.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-xs text-[#696969]">
                    No batting stats recorded yet.
                  </td>
                </tr>
              ) : (
                sortedBatters.map((batter, idx) => (
                  <tr
                    key={batter.key}
                    className={idx === 0 ? 'bg-[#FFFBEB]/80' : 'hover:bg-[#FAFAFC]'}
                  >
                    <td className="px-4 py-2.5 sm:px-5">
                      <div className="flex items-center gap-2 text-[13px] font-bold text-[#1C1C1C]">
                        <span className="w-4 font-mono text-[10px] font-bold text-[#696969]">
                          {idx + 1}
                        </span>
                        <span className="truncate">{batter.name}</span>
                        <span className="shrink-0 font-mono text-[10px] font-semibold text-[#696969]">
                          {teamShort(batter.team)}
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                      {batter.matches}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[13px] font-extrabold tabular-nums text-[#1C1C1C]">
                      {batter.runs}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-[#3F434A]">
                      {batter.hsLabel}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                      {batter.average === null ? '-' : batter.average.toFixed(1)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#3F434A]">
                      {batter.strikeRate.toFixed(1)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#B45309]">
                      {batter.fours}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-[#2563EB] sm:px-5">
                      {batter.sixes}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sortable Bowling Leaderboard */}
      <section className="kb-sheet overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/12 px-4 py-3.5 sm:px-5">
          <div>
            <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">
              {scope === 'season' ? 'Season Bowling Leaders' : 'Match Bowling Leaders'}
            </h3>
            <p className="text-[11px] text-[#696969]">
              {scope === 'season'
                ? 'Combined wickets, economy, and best figures per bowler'
                : 'Live bowler figures for the active match'}
            </p>
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Sort bowlers">
            {(
              [
                { key: 'wickets', label: 'Wickets' },
                { key: 'economy', label: 'Economy' },
                { key: 'best', label: 'Best' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={bowlSort === opt.key}
                onClick={() => setBowlSort(opt.key)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors whitespace-nowrap ${
                  bowlSort === opt.key
                    ? 'bg-[#0B1F17] text-white'
                    : 'bg-[#F4F4F6] text-[#5E636E] hover:text-[#1C1C1C]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[500px] text-left text-sm">
            <thead>
              <tr className="bg-[#F8F8FA] text-[10px] font-bold uppercase tracking-wider text-[#696969]">
                <th className="px-4 py-2.5 sm:px-5">Bowler</th>
                <th className="px-2 py-2.5 text-right">M</th>
                <th className="px-2 py-2.5 text-right">O</th>
                <th className="px-2 py-2.5 text-right">R</th>
                <th className="px-2 py-2.5 text-right">W</th>
                <th className="px-2 py-2.5 text-right">Best</th>
                <th className="px-4 py-2.5 text-right sm:px-5">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10">
              {sortedBowlers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-xs text-[#696969]">
                    No bowling figures recorded yet.
                  </td>
                </tr>
              ) : (
                sortedBowlers.map((bowler, idx) => (
                  <tr
                    key={bowler.key}
                    className={idx === 0 ? 'bg-[#F5F3FF]/80' : 'hover:bg-[#FAFAFC]'}
                  >
                    <td className="px-4 py-2.5 sm:px-5">
                      <div className="flex items-center gap-2 text-[13px] font-bold text-[#1C1C1C]">
                        <span className="w-4 font-mono text-[10px] font-bold text-[#696969]">
                          {idx + 1}
                        </span>
                        <span className="truncate">{bowler.name}</span>
                        <span className="shrink-0 font-mono text-[10px] font-semibold text-[#696969]">
                          {teamShort(bowler.team)}
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                      {bowler.matches}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                      {bowler.overs}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                      {bowler.runsConceded}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[13px] font-extrabold tabular-nums text-[#6D28D9]">
                      {bowler.wickets}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-[#3F434A]">
                      {bowler.bestLabel}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-[#3F434A] sm:px-5">
                      {bowler.economy === null ? '-' : bowler.economy.toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Win Probability Analytics Card */}
      {context && scoreboard && (
        <section className="kb-sheet p-4 sm:p-5" aria-label="Live win probability">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendUp size={17} weight="bold" className="text-[#0D5C3E]" aria-hidden="true" />
              <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">
                Win Probability
              </h3>
            </div>
            <span className="rounded-lg bg-[#F4F4F6] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#5E636E]">
              {winProb
                ? context.status === 'completed'
                  ? 'Final'
                  : 'Live Chase Model'
                : 'Innings 1'}
            </span>
          </div>

          {winProb ? (
            <>
              <div className="mt-3.5 flex items-baseline justify-between gap-3">
                <div>
                  <span className="text-xs font-bold text-[#5E636E]">{context.teamA}</span>
                  <div className="font-mono text-2xl font-extrabold tabular-nums text-[#1C1C1C]">
                    {winProb.teamAPct}%
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold text-[#5E636E]">{context.teamB}</span>
                  <div className="font-mono text-2xl font-extrabold tabular-nums text-[#1C1C1C]">
                    {winProb.teamBPct}%
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[#EAEAEF]">
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${winProb.teamAPct}%`,
                    backgroundColor: getTeamAccent(context.teamA),
                  }}
                />
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${winProb.teamBPct}%`,
                    backgroundColor: getTeamAccent(context.teamB),
                  }}
                />
              </div>

              <p className="mt-2.5 text-xs font-medium text-[#5E636E]">
                {context.status === 'completed' && context.resultText
                  ? context.resultText
                  : scoreboard.target !== null &&
                    scoreboard.runsNeeded !== null &&
                    scoreboard.ballsRemaining !== null
                  ? `Target ${scoreboard.target}, ${context.teamB} need ${scoreboard.runsNeeded} runs in ${scoreboard.ballsRemaining} balls.`
                  : 'Updated after every ball.'}
              </p>
            </>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F8F8FA] px-3.5 py-3">
              <p className="text-xs text-[#5E636E]">
                Live chase probability unlocks when {context.teamB} begin batting in Innings 2.
              </p>
              {projectedScore !== null && (
                <span className="rounded-lg bg-[#EFF8F3] px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-[#0D5C3E]">
                  Projected {projectedScore}
                </span>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
