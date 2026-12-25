import React, { useEffect, useMemo, useState } from 'react';
import { TrendUp } from '@phosphor-icons/react';
import { buildMatchContext } from '../shared/cricket';
import { computeProjectedScore, computeWinProbability } from '../shared/match-analytics';
import { getTeamAccent, getTeamShort } from '../shared/teams';
import type { TournamentState } from '../shared/tournament';
import type { BallRecord, MatchContext } from '../shared/types';
import { SquadsView } from './SquadsView';
import { StatsView } from './StatsView';
import { TournamentView } from './TournamentView';

export type ScorecardSection = 'card' | 'squads' | 'stats' | 'tournament';

interface ScorecardViewProps {
  context: MatchContext | null;
  allBalls: BallRecord[];
  currentInnings: number;
  maxOvers: number;
  tournament?: TournamentState | null;
  section?: ScorecardSection;
  onSectionChange?: (section: ScorecardSection) => void;
}

const SECTION_TABS: Array<{ key: ScorecardSection; label: string }> = [
  { key: 'card', label: 'Scorecard' },
  { key: 'squads', label: 'Playing 11' },
  { key: 'stats', label: 'Stats' },
  { key: 'tournament', label: 'Tournament' },
];

export function ScorecardView({
  context,
  allBalls,
  currentInnings,
  maxOvers,
  tournament = null,
  section,
  onSectionChange,
}: ScorecardViewProps) {
  const [internalSection, setInternalSection] = useState<ScorecardSection>(section ?? 'card');
  const activeSection = section ?? internalSection;

  const setActiveSection = (next: ScorecardSection) => {
    setInternalSection(next);
    onSectionChange?.(next);
  };

  useEffect(() => {
    if (section) setInternalSection(section);
  }, [section]);

  const [selectedInnings, setSelectedInnings] = useState<1 | 2>(
    currentInnings === 2 ? 2 : 1
  );

  const innContext = useMemo(() => {
    if (!context) return null;
    if (selectedInnings === context.scoreboard.innings) return context;
    return buildMatchContext({
      matchId: context.matchId,
      title: context.title,
      teamA: context.teamA,
      teamB: context.teamB,
      status: context.status,
      currentInnings,
      maxOvers,
      balls: allBalls,
      targetInnings: selectedInnings,
    });
  }, [context, allBalls, selectedInnings, currentInnings, maxOvers]);

  const hasInn2 = allBalls.some((b) => b.innings === 2) || currentInnings >= 2;

  const liveScoreboard = context?.scoreboard ?? null;
  const winProb = useMemo(
    () =>
      context && liveScoreboard
        ? computeWinProbability({
            scoreboard: liveScoreboard,
            status: context.status,
            teamA: context.teamA,
            teamB: context.teamB,
          })
        : null,
    [context, liveScoreboard]
  );
  const projectedScore = useMemo(
    () =>
      context && liveScoreboard
        ? computeProjectedScore(liveScoreboard, context.maxOvers)
        : null,
    [context, liveScoreboard]
  );

  const sectionTabs = (
    <div
      className="grid grid-cols-4 gap-1 rounded-xl border border-black/10 bg-[#EAEAEF] p-1"
      role="tablist"
      aria-label="Match centre sections"
    >
      {SECTION_TABS.map((tab) => {
        const active = activeSection === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => setActiveSection(tab.key)}
            className={`min-h-[40px] rounded-[9px] px-2 text-[11px] font-bold transition-colors whitespace-nowrap sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] ${
              active
                ? 'bg-[#0B1F17] text-white shadow-[0_2px_6px_rgba(11,31,23,0.2)]'
                : 'text-[#4A515D] hover:text-[#1A1D21]'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );

  if (activeSection === 'squads') {
    return (
      <div className="space-y-4">
        {sectionTabs}
        <SquadsView
          context={context}
          allBalls={allBalls}
          teamA={context?.teamA ?? 'India'}
          teamB={context?.teamB ?? 'Australia'}
        />
      </div>
    );
  }

  if (activeSection === 'stats') {
    return (
      <div className="space-y-4">
        {sectionTabs}
        <StatsView
          context={context}
          allBalls={allBalls}
          teamA={context?.teamA ?? 'India'}
          teamB={context?.teamB ?? 'Australia'}
          tournament={tournament}
        />
      </div>
    );
  }

  if (activeSection === 'tournament') {
    return (
      <div className="space-y-4">
        {sectionTabs}
        <TournamentView tournament={tournament} />
      </div>
    );
  }

  if (!innContext) {
    return (
      <div className="space-y-4">
        {sectionTabs}
        <div role="status" aria-label="Loading scorecard" className="kb-sheet p-5">
          <div className="h-5 w-44 animate-pulse rounded-lg bg-[#ECECEF]" />
          <div className="mt-4 space-y-2.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-lg bg-[#F4F4F6]" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-kb-view space-y-4">
      {sectionTabs}
      {/* Sushi segmented innings pills */}
      <div
        className="grid grid-cols-2 rounded-xl bg-[#EAEAEF] p-1"
        role="tablist"
        aria-label="Innings selector"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedInnings === 1}
          onClick={() => setSelectedInnings(1)}
          className={`min-h-[40px] rounded-[9px] px-3 text-xs font-bold transition-colors whitespace-nowrap ${
            selectedInnings === 1
              ? 'bg-white text-[#1A1D21] shadow-[0_2px_6px_rgba(16,24,32,0.08)]'
              : 'text-[#4A515D] hover:text-[#1A1D21]'
          }`}
        >
          {innContext.teamA} 1st Inn
        </button>
        <button
          type="button"
          role="tab"
          disabled={!hasInn2}
          aria-selected={selectedInnings === 2}
          onClick={() => setSelectedInnings(2)}
          className={`min-h-[40px] rounded-[9px] px-3 text-xs font-bold transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
            selectedInnings === 2
              ? 'bg-white text-[#1A1D21] shadow-[0_2px_6px_rgba(16,24,32,0.08)]'
              : 'text-[#4A515D] hover:text-[#1A1D21]'
          }`}
        >
          {innContext.teamB} 2nd Inn
        </button>
      </div>

      {/* Compact Win Probability Strip */}
      {context && liveScoreboard && (
        <section
          aria-label="Live win probability"
          className="kb-sheet px-4 py-2.5 sm:px-5"
        >
          {winProb ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#1A1D21]">
                  <TrendUp size={13} weight="bold" className="text-[#0D5C3E]" aria-hidden="true" />
                  Win probability
                </span>
                <span className="font-mono text-[11px] text-[#5F6672] tabular-nums">
                  {context.status === 'completed'
                    ? 'Final result'
                    : liveScoreboard.runsNeeded !== null && liveScoreboard.ballsRemaining !== null
                    ? `${getTeamShort(context.teamB)} need ${liveScoreboard.runsNeeded} in ${liveScoreboard.ballsRemaining}b`
                    : 'Live chase'}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="w-16 shrink-0 font-mono text-xs font-extrabold tabular-nums text-[#1A1D21] whitespace-nowrap">
                  {getTeamShort(context.teamA)} {winProb.teamAPct}%
                </span>
                <div
                  className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full"
                  style={{ backgroundColor: getTeamAccent(context.teamB) }}
                  role="img"
                  aria-label={`${context.teamA} ${winProb.teamAPct} percent, ${context.teamB} ${winProb.teamBPct} percent`}
                >
                  <div
                    className="h-full w-full origin-left transition-transform duration-300"
                    style={{
                      transform: `scaleX(${Math.max(0, Math.min(1, winProb.teamAPct / 100))})`,
                      backgroundColor: getTeamAccent(context.teamA),
                    }}
                  />
                </div>
                <span className="w-16 shrink-0 text-right font-mono text-xs font-extrabold tabular-nums text-[#1A1D21] whitespace-nowrap">
                  {winProb.teamBPct}% {getTeamShort(context.teamB)}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#1A1D21]">
                <TrendUp size={13} weight="bold" className="text-[#0D5C3E]" aria-hidden="true" />
                Win probability
              </span>
              <span className="text-[11px] text-[#5F6672]">
                {projectedScore !== null ? (
                  <>
                    Projected <strong className="font-mono font-bold tabular-nums text-[#0D5C3E]">{projectedScore}</strong>
                    {' '}at {liveScoreboard.runRate.toFixed(2)}/ov
                  </>
                ) : (
                  'Unlocks in 2nd innings'
                )}
              </span>
            </div>
          )}
        </section>
      )}

      {/* Batting Card */}
      <section className="kb-sheet overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/12 px-4 py-3.5 sm:px-5">
          <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">
            {innContext.scoreboard.battingTeam} Batting
          </h3>
          <span className="font-mono text-xs font-bold tabular-nums text-[#0D5C3E]">
            {innContext.scoreboard.runs}/{innContext.scoreboard.wickets} ({innContext.scoreboard.overs} ov)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-[#F8F8FA] text-[10px] font-bold uppercase tracking-wider text-[#5F6672]">
                <th className="whitespace-nowrap px-4 py-2.5 sm:px-5">Batter</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right">R</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right">B</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right">4s</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right">6s</th>
                <th className="whitespace-nowrap px-4 py-2.5 text-right sm:px-5">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10">
              {innContext.battingStats.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-xs text-[#696969]">
                    No batting stats recorded yet.
                  </td>
                </tr>
              ) : (
                innContext.battingStats.map((batter) => (
                  <tr
                    key={batter.name}
                    className={batter.isStriker ? 'bg-[#EFF8F3]' : 'hover:bg-[#FAFAFC]'}
                  >
                    <td className="px-4 py-3 sm:px-5">
                      <div className="text-[13px] font-bold text-[#1C1C1C]">
                        {batter.name}
                        {batter.isStriker && <span className="ml-1 text-[#0D5C3E]">*</span>}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#696969]">
                        {batter.isOut
                          ? batter.dismissal
                          : batter.isAtCrease
                          ? 'not out'
                          : 'batting'}
                      </div>
                    </td>
                    <td className="px-2.5 py-3 text-right font-mono text-[13px] font-bold tabular-nums text-[#1C1C1C]">
                      {batter.runs}
                    </td>
                    <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                      {batter.ballsFaced}
                    </td>
                    <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                      {batter.fours}
                    </td>
                    <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                      {batter.sixes}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#3F434A] sm:px-5">
                      {batter.strikeRate.toFixed(1)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bowling Card */}
      <section className="kb-sheet overflow-hidden">
        <div className="border-b border-black/12 px-4 py-3.5 sm:px-5">
          <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">
            {innContext.scoreboard.bowlingTeam} Bowling
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-[#F8F8FA] text-[10px] font-bold uppercase tracking-wider text-[#5F6672]">
                <th className="whitespace-nowrap px-4 py-2.5 sm:px-5">Bowler</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right">O</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right">M</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right">R</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right">W</th>
                <th className="whitespace-nowrap px-4 py-2.5 text-right sm:px-5">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10">
              {innContext.bowlingStats.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-xs text-[#696969]">
                    No bowling figures recorded yet.
                  </td>
                </tr>
              ) : (
                innContext.bowlingStats.map((bowler) => (
                  <tr
                    key={bowler.name}
                    className={bowler.isCurrent ? 'bg-[#EFF8F3]' : 'hover:bg-[#FAFAFC]'}
                  >
                    <td className="px-4 py-3 text-[13px] font-bold text-[#1C1C1C] sm:px-5">
                      {bowler.name}
                      {bowler.isCurrent && <span className="ml-1 text-[#0D5C3E]">*</span>}
                    </td>
                    <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                      {bowler.overs}
                    </td>
                    <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                      {bowler.maidens}
                    </td>
                    <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                      {bowler.runsConceded}
                    </td>
                    <td className="px-2.5 py-3 text-right font-mono text-[13px] font-bold tabular-nums text-[#0D5C3E]">
                      {bowler.wickets}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-[#3F434A] sm:px-5">
                      {bowler.overs === '0.0' ? '-' : bowler.economy.toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Fall of Wickets & Over-by-Over */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="kb-sheet p-4 sm:p-5">
          <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">Fall of Wickets</h3>
          {innContext.fallOfWickets.length === 0 ? (
            <p className="mt-2.5 text-xs text-[#696969]">No wickets fallen yet.</p>
          ) : (
            <ul className="mt-2.5 divide-y divide-black/10 text-xs">
              {innContext.fallOfWickets.map((fow) => (
                <li key={fow.wicketNumber} className="flex items-center justify-between gap-2 py-2.5">
                  <span className="text-[#1C1C1C]">
                    <span className="rounded-md bg-[#FFF1F2] px-1.5 py-0.5 font-mono font-bold text-[#E23744] tabular-nums">
                      {fow.wicketNumber}-{fow.runs}
                    </span>{' '}
                    <span className="ml-1 font-medium">{fow.batter}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[#696969]">{fow.overs} ov</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="kb-sheet p-4 sm:p-5">
          <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">Over-by-Over</h3>
          {innContext.overByOverRuns.length === 0 ? (
            <p className="mt-2.5 text-xs text-[#696969]">No overs started yet.</p>
          ) : (
            <ul className="mt-2.5 divide-y divide-black/10 text-xs">
              {innContext.overByOverRuns.map((ov) => (
                <li key={ov.over} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <span className="font-bold text-[#1C1C1C]">Over {ov.over}</span>
                    <span className="ml-2 font-mono text-[11px] text-[#5E636E]">
                      {ov.balls.join('  ')}
                    </span>
                  </div>
                  <span className="font-mono font-bold tabular-nums text-[#1C1C1C] whitespace-nowrap">
                    {ov.runs} r
                    {ov.wickets > 0 && <span className="ml-1.5 text-[#E23744]">{ov.wickets}w</span>}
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
