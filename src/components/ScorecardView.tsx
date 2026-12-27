import { useEffect, useMemo, useState } from 'react';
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

  const hasInn2 = allBalls.some((b) => b.innings === 2) || currentInnings >= 2;
  const effectiveSelectedInnings: 1 | 2 = selectedInnings === 2 && hasInn2 ? 2 : 1;

  // Reset to 1st innings automatically when match_reset starts a new match
  useEffect(() => {
    if (currentInnings === 1 && !hasInn2 && selectedInnings === 2) {
      setSelectedInnings(1);
    }
  }, [currentInnings, hasInn2, selectedInnings]);

  const innContext = useMemo(() => {
    if (!context) return null;
    if (effectiveSelectedInnings === context.scoreboard.innings) return context;
    return buildMatchContext({
      matchId: context.matchId,
      title: context.title,
      teamA: context.teamA,
      teamB: context.teamB,
      status: context.status,
      currentInnings,
      maxOvers,
      balls: allBalls,
      targetInnings: effectiveSelectedInnings,
    });
  }, [context, allBalls, effectiveSelectedInnings, currentInnings, maxOvers]);

  const inn1Overs = useMemo(() => {
    const map = new Map<number, { runs: number; wickets: number }>();
    for (const b of allBalls) {
      if (b.innings !== 1) continue;
      const cur = map.get(b.over) ?? { runs: 0, wickets: 0 };
      cur.runs += b.totalRuns;
      if (b.isWicket) cur.wickets += 1;
      map.set(b.over, cur);
    }
    return map;
  }, [allBalls]);

  const inn2Overs = useMemo(() => {
    const map = new Map<number, { runs: number; wickets: number }>();
    for (const b of allBalls) {
      if (b.innings !== 2) continue;
      const cur = map.get(b.over) ?? { runs: 0, wickets: 0 };
      cur.runs += b.totalRuns;
      if (b.isWicket) cur.wickets += 1;
      map.set(b.over, cur);
    }
    return map;
  }, [allBalls]);

  const maxOverRuns = useMemo(() => {
    let peak = 12;
    for (const v of inn1Overs.values()) peak = Math.max(peak, v.runs);
    for (const v of inn2Overs.values()) peak = Math.max(peak, v.runs);
    return peak;
  }, [inn1Overs, inn2Overs]);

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
      className="flex items-center gap-1 border-b border-black/10 pb-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:hidden"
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
            className={`relative min-h-[40px] shrink-0 px-3.5 pb-2 pt-1.5 text-xs font-bold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0D5C3E] sm:px-4 sm:text-[13px] ${
              active
                ? 'text-[#0D5C3E]'
                : 'text-[#5F6672] hover:text-[#1A1D21]'
            }`}
          >
            {tab.label}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-2 bottom-0 h-[2.5px] rounded-t-full bg-[#0D5C3E] transition-[opacity,transform] duration-150 ${
                active ? 'scale-x-100 opacity-100' : 'scale-x-50 opacity-0'
              }`}
            />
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
        <TournamentView
          tournament={tournament}
          liveTeams={context ? [context.teamA, context.teamB] : []}
        />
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
      {/* Compact segmented innings pills */}
      <div
        className="grid w-full grid-cols-2 rounded-xl bg-[#EAEAEF] p-1 sm:inline-grid sm:w-auto sm:min-w-[340px]"
        role="tablist"
        aria-label="Innings selector"
      >
        <button
          type="button"
          role="tab"
          aria-selected={effectiveSelectedInnings === 1}
          onClick={() => setSelectedInnings(1)}
          className={`min-h-[40px] rounded-[9px] px-4 text-xs font-bold transition-colors whitespace-nowrap ${
            effectiveSelectedInnings === 1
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
          aria-selected={effectiveSelectedInnings === 2}
          onClick={() => setSelectedInnings(2)}
          className={`min-h-[40px] rounded-[9px] px-4 text-xs font-bold transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
            effectiveSelectedInnings === 2
              ? 'bg-white text-[#1A1D21] shadow-[0_2px_6px_rgba(16,24,32,0.08)]'
              : 'text-[#4A515D] hover:text-[#1A1D21]'
          }`}
        >
          {innContext.teamB} 2nd Inn
        </button>
      </div>

      {/* Unified Manhattan Over-by-Over Runs Chart (shared baseline, gridlines, wicket legend & live indicator) */}
      {context && liveScoreboard && (
        <section
          aria-label="Over-by-over run comparison"
          className="kb-sheet p-4 sm:px-5 sm:py-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-display text-sm font-extrabold text-[#1A1D21]">
              <TrendUp size={15} weight="bold" className="text-[#0D5C3E]" aria-hidden="true" />
              Over-by-Over Runs
            </span>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#5F6672]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: getTeamAccent(context.teamA) }} aria-hidden="true" />
                {getTeamShort(context.teamA)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: getTeamAccent(context.teamB) }} aria-hidden="true" />
                {getTeamShort(context.teamB)}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#E23744]" aria-hidden="true" />
                W
              </span>
              {!winProb && projectedScore !== null && (
                <span className="rounded-md bg-[#EFF8F3] px-2 py-0.5 font-bold tabular-nums text-[#0D5C3E]">
                  Proj {projectedScore}
                </span>
              )}
            </div>
          </div>

          <div
            className="relative mt-3 pl-6"
            role="img"
            aria-label={`Over-by-over run comparison for ${context.teamA} and ${context.teamB}`}
          >
            {/* Subtle Y-axis tick labels */}
            <div
              className="pointer-events-none absolute bottom-9 left-0 top-2 flex w-5 flex-col justify-between text-right text-[9px] font-semibold leading-none tabular-nums text-[#5F6672]"
              aria-hidden="true"
            >
              <span>{maxOverRuns}</span>
              <span>{Math.round(maxOverRuns / 2)}</span>
              <span>0</span>
            </div>

            {/* Shared horizontal gridlines & baseline */}
            <div className="pointer-events-none absolute inset-x-0 bottom-9 left-6 top-2 flex flex-col justify-between">
              <div className="border-t border-dashed border-black/10" />
              <div className="border-t border-dashed border-black/10" />
              <div className="border-t border-black/15" />
            </div>

            <div className="relative z-10 grid grid-cols-5 gap-2 sm:gap-4">
              {Array.from({ length: maxOvers }, (_, idx) => {
                const ov = idx + 1;
                const a = inn1Overs.get(ov);
                const b = inn2Overs.get(ov);
                const aPct = a && a.runs > 0 ? Math.max(6, Math.round((a.runs / maxOverRuns) * 100)) : 0;
                const bPct = b && b.runs > 0 ? Math.max(6, Math.round((b.runs / maxOverRuns) * 100)) : 0;
                const activeInnLegal = liveScoreboard.legalBalls;
                const activeOverNum = Math.floor(activeInnLegal / 6) + 1;
                const isInProgress =
                  context.status === 'live' &&
                  activeInnLegal % 6 !== 0 &&
                  ov === activeOverNum;
                return (
                  <div key={ov} className="flex flex-col items-center">
                    <div className="flex h-24 w-full items-end justify-center gap-1.5 px-1 pt-2 sm:h-28 sm:gap-2">
                      <div className="flex h-full w-3.5 flex-col items-center justify-end sm:w-6">
                        {a && (
                          <>
                            {a.wickets > 0 &&
                              (a.wickets > 1 ? (
                                <span
                                  className="mb-1 rounded-full bg-[#E23744] px-1 text-[8px] font-extrabold leading-[13px] text-white ring-1 ring-white"
                                  title={`${a.wickets} wickets`}
                                >
                                  {a.wickets}W
                                </span>
                              ) : (
                                <span
                                  className="mb-1 h-2 w-2 shrink-0 rounded-full bg-[#E23744] ring-1 ring-white"
                                  title="1 wicket"
                                />
                              ))}
                            {a.runs > 0 ? (
                              <div
                                className="w-full rounded-t-[4px] transition-[height] duration-300"
                                style={{ height: `${aPct}%`, backgroundColor: getTeamAccent(context.teamA) }}
                                title={`${context.teamA} Over ${ov}: ${a.runs} runs`}
                              />
                            ) : (
                              <div
                                className="h-[2px] w-full rounded-full opacity-55"
                                style={{ backgroundColor: getTeamAccent(context.teamA) }}
                                title={`${context.teamA} Over ${ov}: 0 runs`}
                              />
                            )}
                          </>
                        )}
                      </div>
                      <div className="flex h-full w-3.5 flex-col items-center justify-end sm:w-6">
                        {b && (
                          <>
                            {b.wickets > 0 &&
                              (b.wickets > 1 ? (
                                <span
                                  className="mb-1 rounded-full bg-[#E23744] px-1 text-[8px] font-extrabold leading-[13px] text-white ring-1 ring-white"
                                  title={`${b.wickets} wickets`}
                                >
                                  {b.wickets}W
                                </span>
                              ) : (
                                <span
                                  className="mb-1 h-2 w-2 shrink-0 rounded-full bg-[#E23744] ring-1 ring-white"
                                  title="1 wicket"
                                />
                              ))}
                            {b.runs > 0 ? (
                              <div
                                className="w-full rounded-t-[4px] transition-[height] duration-300"
                                style={{ height: `${bPct}%`, backgroundColor: getTeamAccent(context.teamB) }}
                                title={`${context.teamB} Over ${ov}: ${b.runs} runs`}
                              />
                            ) : (
                              <div
                                className="h-[2px] w-full rounded-full opacity-55"
                                style={{ backgroundColor: getTeamAccent(context.teamB) }}
                                title={`${context.teamB} Over ${ov}: 0 runs`}
                              />
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    <div className="mt-1.5 h-[30px] text-center leading-tight">
                      <div className="text-[10px] font-bold text-[#4A515D]">
                        Ov {ov}
                        {isInProgress && (
                          <span className="ml-0.5 text-[#0D5C3E]" title="Over in progress">
                            *
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-semibold tabular-nums text-[#5F6672]">
                        {a ? a.runs : '-'} / {b ? b.runs : '-'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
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
                <th className="w-12 whitespace-nowrap px-2.5 py-2.5 text-right sm:w-16">R</th>
                <th className="w-12 whitespace-nowrap px-2.5 py-2.5 text-right sm:w-16">B</th>
                <th className="w-12 whitespace-nowrap px-2.5 py-2.5 text-right sm:w-14">4s</th>
                <th className="w-12 whitespace-nowrap px-2.5 py-2.5 text-right sm:w-14">6s</th>
                <th className="w-16 whitespace-nowrap px-4 py-2.5 text-right sm:w-20 sm:px-5">SR</th>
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
                        {batter.isStriker && <span className="text-[#0D5C3E]">*</span>}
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
                <th className="w-12 whitespace-nowrap px-2.5 py-2.5 text-right sm:w-16">O</th>
                <th className="w-12 whitespace-nowrap px-2.5 py-2.5 text-right sm:w-14">M</th>
                <th className="w-12 whitespace-nowrap px-2.5 py-2.5 text-right sm:w-16">R</th>
                <th className="w-12 whitespace-nowrap px-2.5 py-2.5 text-right sm:w-14">W</th>
                <th className="w-16 whitespace-nowrap px-4 py-2.5 text-right sm:w-20 sm:px-5">Econ</th>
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
                      {bowler.isCurrent && <span className="text-[#0D5C3E]">*</span>}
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
