import React, { useMemo, useState } from 'react';
import {
  ChartBar,
  Crown,
  Flame,
  Lightning,
  Medal,
  Target,
  Trophy,
} from '@phosphor-icons/react';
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

const TOP_LIMIT = 5;

function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}

interface TopFiveRow {
  key: string;
  name: string;
  team: string;
  meta: string;
  value: string;
}

interface TopFiveCardProps {
  title: string;
  metricLabel: string;
  icon: React.ComponentType<{ size?: number; weight?: 'bold' | 'fill' | 'duotone'; className?: string }>;
  iconClass: string;
  valueClass: string;
  topRowClass: string;
  rows: TopFiveRow[];
  emptyText: string;
}

function TopFiveCard({
  title,
  metricLabel,
  icon: Icon,
  iconClass,
  valueClass,
  topRowClass,
  rows,
  emptyText,
}: TopFiveCardProps) {
  return (
    <section className="kb-sheet overflow-hidden" aria-label={`${title} top ${TOP_LIMIT}`}>
      <div className="flex items-center justify-between gap-2 border-b border-black/10 px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${iconClass}`}>
            <Icon size={13} weight="bold" />
          </span>
          <h3 className="truncate font-display text-[13px] font-extrabold text-[#1A1D21]">
            {title}
          </h3>
        </div>
        <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-wider text-[#5F6672]">
          {metricLabel}
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-[#5F6672]">{emptyText}</div>
      ) : (
        <ol className="divide-y divide-black/8">
          {rows.map((row, idx) => (
            <li
              key={row.key}
              className={`flex items-center justify-between gap-3 px-4 py-2.5 ${
                idx === 0 ? topRowClass : 'hover:bg-[#FAFAFC]'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`w-4 shrink-0 font-mono text-[11px] font-bold tabular-nums ${
                    idx === 0 ? valueClass : 'text-[#5F6672]'
                  }`}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-bold text-[#1A1D21]">
                      {row.name}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] font-semibold text-[#5F6672]">
                      {getTeamShort(row.team)}
                    </span>
                  </div>
                  <div className="truncate font-mono text-[10px] tabular-nums text-[#5F6672]">
                    {row.meta}
                  </div>
                </div>
              </div>
              <span
                className={`shrink-0 font-mono text-[13px] font-extrabold tabular-nums ${
                  idx === 0 ? valueClass : 'text-[#1A1D21]'
                }`}
              >
                {row.value}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function StatsView({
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

  const topBatters = useMemo(() => {
    const list = [...summary.batters];
    list.sort((a, b) => {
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
    return list.slice(0, TOP_LIMIT);
  }, [summary.batters, batSort]);

  const topBowlers = useMemo(() => {
    const list = [...summary.bowlers];
    list.sort((a, b) => {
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
    return list.slice(0, TOP_LIMIT);
  }, [summary.bowlers, bowlSort]);

  const categoryTables = useMemo(() => {
    const highestScoreRows: TopFiveRow[] = [...summary.batters]
      .filter((b) => b.highestScore > 0 || b.ballsFaced > 0)
      .sort(
        (a, b) =>
          b.highestScore - a.highestScore ||
          Number(b.highestNotOut) - Number(a.highestNotOut) ||
          b.runs - a.runs
      )
      .slice(0, TOP_LIMIT)
      .map((b) => ({
        key: b.key,
        name: b.name,
        team: b.team,
        meta: `${b.matches} ${pluralize(b.matches, 'match', 'matches')}, SR ${b.strikeRate.toFixed(1)}`,
        value: b.hsLabel,
      }));

    const mostSixesRows: TopFiveRow[] = [...summary.batters]
      .filter((b) => b.sixes > 0)
      .sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)
      .slice(0, TOP_LIMIT)
      .map((b) => ({
        key: b.key,
        name: b.name,
        team: b.team,
        meta: `${b.runs} runs in ${b.ballsFaced}b`,
        value: `${b.sixes}`,
      }));

    const mostFoursRows: TopFiveRow[] = [...summary.batters]
      .filter((b) => b.fours > 0)
      .sort((a, b) => b.fours - a.fours || b.runs - a.runs)
      .slice(0, TOP_LIMIT)
      .map((b) => ({
        key: b.key,
        name: b.name,
        team: b.team,
        meta: `${b.runs} runs in ${b.ballsFaced}b`,
        value: `${b.fours}`,
      }));

    const bestStrikeRateRows: TopFiveRow[] = [...summary.batters]
      .filter((b) => b.ballsFaced >= 4)
      .sort((a, b) => b.strikeRate - a.strikeRate || b.runs - a.runs)
      .slice(0, TOP_LIMIT)
      .map((b) => ({
        key: b.key,
        name: b.name,
        team: b.team,
        meta: `${b.runs} off ${b.ballsFaced}b`,
        value: b.strikeRate.toFixed(1),
      }));

    const bestEconomyRows: TopFiveRow[] = [...summary.bowlers]
      .filter((b) => b.legalBalls >= 6 && b.economy !== null)
      .sort((a, b) => (a.economy ?? 99) - (b.economy ?? 99) || b.wickets - a.wickets)
      .slice(0, TOP_LIMIT)
      .map((b) => ({
        key: b.key,
        name: b.name,
        team: b.team,
        meta: `${b.overs} ov, ${b.wickets}w`,
        value: (b.economy ?? 0).toFixed(2),
      }));

    const bestFiguresRows: TopFiveRow[] = [...summary.bowlers]
      .filter((b) => b.legalBalls > 0 || b.bestWickets > 0)
      .sort(
        (a, b) =>
          b.bestWickets - a.bestWickets ||
          a.bestRuns - b.bestRuns ||
          b.wickets - a.wickets
      )
      .slice(0, TOP_LIMIT)
      .map((b) => ({
        key: b.key,
        name: b.name,
        team: b.team,
        meta: `${b.wickets}w across ${b.overs} ov`,
        value: b.bestLabel,
      }));

    return [
      {
        title: 'Highest Score',
        metricLabel: 'Top 5 HS',
        icon: Trophy,
        iconClass: 'bg-[#EAF4EF] text-[#0D5C3E]',
        valueClass: 'text-[#0D5C3E]',
        topRowClass: 'bg-[#EAF4EF]/65',
        rows: highestScoreRows,
        emptyText: 'No batting scores recorded yet.',
      },
      {
        title: 'Most Sixes',
        metricLabel: 'Top 5 6s',
        icon: Lightning,
        iconClass: 'bg-[#EFF6FF] text-[#1D4ED8]',
        valueClass: 'text-[#1D4ED8]',
        topRowClass: 'bg-[#EFF6FF]/75',
        rows: mostSixesRows,
        emptyText: 'No sixes hit yet.',
      },
      {
        title: 'Most Fours',
        metricLabel: 'Top 5 4s',
        icon: Flame,
        iconClass: 'bg-[#FFF6E5] text-[#9A5B00]',
        valueClass: 'text-[#9A5B00]',
        topRowClass: 'bg-[#FFF6E5]/75',
        rows: mostFoursRows,
        emptyText: 'No fours hit yet.',
      },
      {
        title: 'Best Strike Rate',
        metricLabel: 'Min 4b',
        icon: ChartBar,
        iconClass: 'bg-[#EAF4EF] text-[#0D5C3E]',
        valueClass: 'text-[#0D5C3E]',
        topRowClass: 'bg-[#EAF4EF]/65',
        rows: bestStrikeRateRows,
        emptyText: 'Minimum 4 balls faced required.',
      },
      {
        title: 'Best Economy',
        metricLabel: 'Min 1 ov',
        icon: Target,
        iconClass: 'bg-[#EEF0F3] text-[#3F4550]',
        valueClass: 'text-[#1A1D21]',
        topRowClass: 'bg-[#F4F4F6]',
        rows: bestEconomyRows,
        emptyText: 'Minimum 1.0 over bowled required.',
      },
      {
        title: 'Best Figures',
        metricLabel: 'Top 5 W/R',
        icon: Medal,
        iconClass: 'bg-[#FEF1F2] text-[#D92D3A]',
        valueClass: 'text-[#D92D3A]',
        topRowClass: 'bg-[#FEF1F2]/75',
        rows: bestFiguresRows,
        emptyText: 'No bowling figures recorded yet.',
      },
    ];
  }, [summary.batters, summary.bowlers]);

  const seasonLabel = tournament ? `Season ${tournament.season}` : 'Current Season';

  return (
    <div className="animate-kb-view space-y-4">
      {/* Header and Season vs Match Toggle */}
      <section className="kb-sheet flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <div className="min-w-0">
          <h2 className="font-display text-base font-extrabold text-[#1A1D21]">
            {tournament ? `${tournament.name} Stats` : 'Tournament Stats'}
          </h2>
          <p className="mt-0.5 text-xs text-[#5F6672]">
            {scope === 'season'
              ? `${seasonLabel} top ${TOP_LIMIT} leaders across ${summary.matchesCount} ${pluralize(summary.matchesCount, 'match', 'matches')}`
              : `${teamA} vs ${teamB} top ${TOP_LIMIT} match leaders`}
          </p>
        </div>

        <div
          className="inline-flex rounded-xl bg-[#EAEAEF] p-1"
          role="tablist"
          aria-label="Stats scope"
        >
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'season'}
            onClick={() => setScope('season')}
            className={`min-h-[38px] rounded-[9px] px-3.5 text-xs font-bold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] ${
              scope === 'season'
                ? 'bg-white text-[#1A1D21] shadow-[0_2px_6px_rgba(16,24,32,0.08)]'
                : 'text-[#4A515D] hover:text-[#1A1D21]'
            }`}
          >
            Season Stats
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'match'}
            onClick={() => setScope('match')}
            className={`min-h-[38px] rounded-[9px] px-3.5 text-xs font-bold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] ${
              scope === 'match'
                ? 'bg-white text-[#1A1D21] shadow-[0_2px_6px_rgba(16,24,32,0.08)]'
                : 'text-[#4A515D] hover:text-[#1A1D21]'
            }`}
          >
            This Match
          </button>
        </div>
      </section>

      {/* Orange Cap and Purple Cap Spotlight Cards */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Cap holders">
        <div className="kb-sheet overflow-hidden border-[#F59E0B]/35 bg-[#FFFDF6] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#9A5B00]">
              <Crown size={15} weight="fill" aria-hidden="true" />
              Orange Cap
            </span>
            <span className="text-[11px] font-semibold text-[#9A5B00]">Most runs</span>
          </div>

          {summary.orangeCap ? (
            <>
              <div className="mt-3 flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-display text-lg font-extrabold text-[#1A1D21]">
                    {summary.orangeCap.name}
                  </div>
                  <div className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5F6672]">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: getTeamAccent(summary.orangeCap.team) }}
                      aria-hidden="true"
                    />
                    {summary.orangeCap.team}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-3xl font-extrabold leading-none tabular-nums text-[#B45309]">
                    {summary.orangeCap.runs}
                  </div>
                  <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#5F6672]">
                    {pluralize(summary.orangeCap.runs, 'Run', 'Runs')}
                  </div>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-5 gap-1.5 border-t border-black/10 pt-3 text-center font-mono">
                <div>
                  <div className="text-[10px] text-[#5F6672]">M</div>
                  <div className="text-xs font-bold tabular-nums text-[#1A1D21]">
                    {summary.orangeCap.matches}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#5F6672]">HS</div>
                  <div className="text-xs font-bold tabular-nums text-[#1A1D21]">
                    {summary.orangeCap.hsLabel}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#5F6672]">SR</div>
                  <div className="text-xs font-bold tabular-nums text-[#1A1D21]">
                    {summary.orangeCap.strikeRate.toFixed(1)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#5F6672]">4s</div>
                  <div className="text-xs font-bold tabular-nums text-[#9A5B00]">
                    {summary.orangeCap.fours}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#5F6672]">6s</div>
                  <div className="text-xs font-bold tabular-nums text-[#1D4ED8]">
                    {summary.orangeCap.sixes}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <p className="mt-4 text-xs text-[#5F6672]">
              Waiting for the first runs to crown the Orange Cap leader.
            </p>
          )}
        </div>

        <div className="kb-sheet overflow-hidden border-[#8B5CF6]/35 bg-[#FCFAFF] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6D28D9]">
              <Crown size={15} weight="fill" aria-hidden="true" />
              Purple Cap
            </span>
            <span className="text-[11px] font-semibold text-[#5B21B6]">Most wickets</span>
          </div>

          {summary.purpleCap ? (
            <>
              <div className="mt-3 flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-display text-lg font-extrabold text-[#1A1D21]">
                    {summary.purpleCap.name}
                  </div>
                  <div className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5F6672]">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: getTeamAccent(summary.purpleCap.team) }}
                      aria-hidden="true"
                    />
                    {summary.purpleCap.team}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-3xl font-extrabold leading-none tabular-nums text-[#6D28D9]">
                    {summary.purpleCap.wickets}
                  </div>
                  <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#5F6672]">
                    {pluralize(summary.purpleCap.wickets, 'Wicket', 'Wickets')}
                  </div>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-5 gap-1.5 border-t border-black/10 pt-3 text-center font-mono">
                <div>
                  <div className="text-[10px] text-[#5F6672]">M</div>
                  <div className="text-xs font-bold tabular-nums text-[#1A1D21]">
                    {summary.purpleCap.matches}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#5F6672]">Best</div>
                  <div className="text-xs font-bold tabular-nums text-[#6D28D9]">
                    {summary.purpleCap.bestLabel}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#5F6672]">Econ</div>
                  <div className="text-xs font-bold tabular-nums text-[#1A1D21]">
                    {summary.purpleCap.economy === null ? '-' : summary.purpleCap.economy.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#5F6672]">O</div>
                  <div className="text-xs font-bold tabular-nums text-[#1A1D21]">
                    {summary.purpleCap.overs}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#5F6672]">R</div>
                  <div className="text-xs font-bold tabular-nums text-[#1A1D21]">
                    {summary.purpleCap.runsConceded}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <p className="mt-4 text-xs text-[#5F6672]">
              Waiting for the first wicket to crown the Purple Cap leader.
            </p>
          )}
        </div>
      </section>

      {/* Top 5 Batting Leaders Table */}
      <section className="kb-sheet overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 px-4 py-3 sm:px-5">
          <div>
            <h3 className="font-display text-sm font-extrabold text-[#1A1D21]">
              Top 5 Batters
            </h3>
            <p className="text-[11px] text-[#5F6672]">
              {scope === 'season' ? 'Season leaders ranked by selection' : 'Active match leaders'}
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
                className={`min-h-[34px] rounded-lg px-3 text-[11px] font-bold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] ${
                  batSort === opt.key
                    ? 'bg-[#0B1F17] text-white'
                    : 'bg-[#F4F4F6] text-[#4A515D] hover:text-[#1A1D21]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead>
              <tr className="bg-[#F8F8FA] text-[10px] font-bold uppercase tracking-wider text-[#5F6672]">
                <th className="whitespace-nowrap px-4 py-2.5 sm:px-5">Batter</th>
                <th className="whitespace-nowrap px-2 py-2.5 text-right">M</th>
                <th className={`whitespace-nowrap px-2 py-2.5 text-right ${batSort === 'runs' ? 'text-[#9A5B00]' : ''}`}>R</th>
                <th className={`whitespace-nowrap px-2 py-2.5 text-right ${batSort === 'hs' ? 'text-[#0D5C3E]' : ''}`}>HS</th>
                <th className={`whitespace-nowrap px-2 py-2.5 text-right ${batSort === 'avg' ? 'text-[#0D5C3E]' : ''}`}>Avg</th>
                <th className={`whitespace-nowrap px-2 py-2.5 text-right ${batSort === 'sr' ? 'text-[#0D5C3E]' : ''}`}>SR</th>
                <th className={`whitespace-nowrap px-2 py-2.5 text-right ${batSort === 'fours' ? 'text-[#9A5B00]' : ''}`}>4s</th>
                <th className={`whitespace-nowrap px-4 py-2.5 text-right sm:px-5 ${batSort === 'sixes' ? 'text-[#1D4ED8]' : ''}`}>6s</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/8">
              {topBatters.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-7 text-center text-xs text-[#5F6672]">
                    No batting stats recorded yet.
                  </td>
                </tr>
              ) : (
                topBatters.map((batter, idx) => (
                  <tr
                    key={batter.key}
                    className={idx === 0 ? 'bg-[#FFF6E5]/60' : 'hover:bg-[#FAFAFC]'}
                  >
                    <td className="px-4 py-2.5 sm:px-5">
                      <div className="flex items-center gap-2 text-[13px] font-bold text-[#1A1D21]">
                        <span className="w-4 font-mono text-[10px] font-bold text-[#5F6672]">
                          {idx + 1}
                        </span>
                        <span className="truncate">{batter.name}</span>
                        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-semibold text-[#5F6672]">
                          <span
                            className="h-2 w-2 rounded-full ring-1 ring-black/10"
                            style={{ backgroundColor: getTeamAccent(batter.team) }}
                            aria-hidden="true"
                          />
                          {getTeamShort(batter.team)}
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#5F6672]">
                      {batter.matches}
                    </td>
                    <td className={`px-2 py-2.5 text-right font-mono text-[13px] tabular-nums ${batSort === 'runs' ? 'font-extrabold text-[#9A5B00]' : 'font-bold text-[#1A1D21]'}`}>
                      {batter.runs}
                    </td>
                    <td className={`px-2 py-2.5 text-right font-mono text-xs tabular-nums ${batSort === 'hs' ? 'font-extrabold text-[#0D5C3E]' : 'font-semibold text-[#3F4550]'}`}>
                      {batter.hsLabel}
                    </td>
                    <td className={`px-2 py-2.5 text-right font-mono text-xs tabular-nums ${batSort === 'avg' ? 'font-extrabold text-[#0D5C3E]' : 'text-[#5F6672]'}`}>
                      {batter.average === null ? '-' : batter.average.toFixed(1)}
                    </td>
                    <td className={`px-2 py-2.5 text-right font-mono text-xs tabular-nums ${batSort === 'sr' ? 'font-extrabold text-[#0D5C3E]' : 'text-[#3F4550]'}`}>
                      {batter.strikeRate.toFixed(1)}
                    </td>
                    <td className={`px-2 py-2.5 text-right font-mono text-xs tabular-nums ${batSort === 'fours' ? 'font-extrabold text-[#9A5B00]' : 'text-[#3F4550]'}`}>
                      {batter.fours}
                    </td>
                    <td className={`px-4 py-2.5 text-right font-mono text-xs tabular-nums sm:px-5 ${batSort === 'sixes' ? 'font-extrabold text-[#1D4ED8]' : 'text-[#3F4550]'}`}>
                      {batter.sixes}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Top 5 Bowling Leaders Table */}
      <section className="kb-sheet overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 px-4 py-3 sm:px-5">
          <div>
            <h3 className="font-display text-sm font-extrabold text-[#1A1D21]">
              Top 5 Bowlers
            </h3>
            <p className="text-[11px] text-[#5F6672]">
              {scope === 'season' ? 'Season leaders ranked by selection' : 'Active match leaders'}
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
                className={`min-h-[34px] rounded-lg px-3 text-[11px] font-bold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] ${
                  bowlSort === opt.key
                    ? 'bg-[#0B1F17] text-white'
                    : 'bg-[#F4F4F6] text-[#4A515D] hover:text-[#1A1D21]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-sm">
            <thead>
              <tr className="bg-[#F8F8FA] text-[10px] font-bold uppercase tracking-wider text-[#5F6672]">
                <th className="whitespace-nowrap px-4 py-2.5 sm:px-5">Bowler</th>
                <th className="whitespace-nowrap px-2 py-2.5 text-right">M</th>
                <th className="whitespace-nowrap px-2 py-2.5 text-right">O</th>
                <th className="whitespace-nowrap px-2 py-2.5 text-right">R</th>
                <th className={`whitespace-nowrap px-2 py-2.5 text-right ${bowlSort === 'wickets' ? 'text-[#6D28D9]' : ''}`}>W</th>
                <th className={`whitespace-nowrap px-2 py-2.5 text-right ${bowlSort === 'best' ? 'text-[#6D28D9]' : ''}`}>Best</th>
                <th className={`whitespace-nowrap px-4 py-2.5 text-right sm:px-5 ${bowlSort === 'economy' ? 'text-[#0D5C3E]' : ''}`}>Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/8">
              {topBowlers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-7 text-center text-xs text-[#5F6672]">
                    No bowling figures recorded yet.
                  </td>
                </tr>
              ) : (
                topBowlers.map((bowler, idx) => (
                  <tr
                    key={bowler.key}
                    className={idx === 0 ? 'bg-[#F5F3FF]/75' : 'hover:bg-[#FAFAFC]'}
                  >
                    <td className="px-4 py-2.5 sm:px-5">
                      <div className="flex items-center gap-2 text-[13px] font-bold text-[#1A1D21]">
                        <span className="w-4 font-mono text-[10px] font-bold text-[#5F6672]">
                          {idx + 1}
                        </span>
                        <span className="truncate">{bowler.name}</span>
                        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-semibold text-[#5F6672]">
                          <span
                            className="h-2 w-2 rounded-full ring-1 ring-black/10"
                            style={{ backgroundColor: getTeamAccent(bowler.team) }}
                            aria-hidden="true"
                          />
                          {getTeamShort(bowler.team)}
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#5F6672]">
                      {bowler.matches}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#5F6672]">
                      {bowler.overs}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#5F6672]">
                      {bowler.runsConceded}
                    </td>
                    <td className={`px-2 py-2.5 text-right font-mono text-[13px] tabular-nums ${bowlSort === 'wickets' ? 'font-extrabold text-[#6D28D9]' : 'font-bold text-[#6D28D9]'}`}>
                      {bowler.wickets}
                    </td>
                    <td className={`px-2 py-2.5 text-right font-mono text-xs tabular-nums ${bowlSort === 'best' ? 'font-extrabold text-[#6D28D9]' : 'font-semibold text-[#3F4550]'}`}>
                      {bowler.bestLabel}
                    </td>
                    <td className={`px-4 py-2.5 text-right font-mono text-xs tabular-nums sm:px-5 ${bowlSort === 'economy' ? 'font-extrabold text-[#0D5C3E]' : 'text-[#3F4550]'}`}>
                      {bowler.economy === null ? '-' : bowler.economy.toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Top 5 Category Leader Tables (every category capped at 5 rows) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {categoryTables.map((table) => (
          <TopFiveCard key={table.title} {...table} />
        ))}
      </div>
    </div>
  );
}
