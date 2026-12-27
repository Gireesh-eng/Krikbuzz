import { useMemo, useState } from 'react';
import { CalendarBlank, CheckCircle, Crown, Trophy } from '@phosphor-icons/react';
import { formatOvers } from '../shared/cricket';
import { getTeamShort } from '../shared/teams';
import {
  getTrophyCounts,
  type TournamentStanding,
  type TournamentState,
} from '../shared/tournament';

interface TournamentViewProps {
  tournament: TournamentState | null;
  liveTeams?: string[];
}

type FixtureFilter = 'all' | 'A' | 'B' | 'knockout';

function GroupTable({
  title,
  rows,
  liveTeams = [],
}: {
  title: string;
  rows: TournamentStanding[];
  liveTeams?: string[];
}) {
  return (
    <section className="kb-sheet overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/12 px-4 py-3 sm:px-5">
        <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">{title}</h3>
        <span className="text-[11px] font-medium text-[#696969]">Top 2 qualify</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="bg-[#F8F8FA] text-[10px] font-bold uppercase tracking-wider text-[#696969]">
              <th className="px-3.5 py-2 sm:px-5">Team</th>
              <th className="px-2 py-2 text-right">P</th>
              <th className="px-2 py-2 text-right">W</th>
              <th className="px-2 py-2 text-right">L</th>
              <th className="px-2 py-2 text-right">NRR</th>
              <th className="py-2 pl-2 pr-4 text-right sm:pr-2">Pts</th>
              <th className="hidden px-4 py-2 text-right sm:table-cell sm:px-5">Form</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const isCutoff = index === 1;
              return (
                <tr
                  key={row.team}
                  className={`${
                    isCutoff
                      ? 'border-b-2 border-dashed border-[#0D5C3E]/55'
                      : 'border-b border-black/10'
                  } ${row.qualified ? 'bg-[#EFF8F3]/60' : 'hover:bg-[#FAFAFC]'}`}
                >
                  <td className="px-3.5 py-2.5 sm:px-5">
                    <div className="flex items-center gap-2">
                      <span className="w-4 shrink-0 font-mono text-[11px] font-bold tabular-nums text-[#696969]">
                        {index + 1}
                      </span>
                      <span className="text-[13px] font-bold text-[#1C1C1C]">{row.team}</span>
                      {liveTeams.includes(row.team) && (
                        <span
                          title="Playing now"
                          aria-label="Playing now"
                          className="inline-flex shrink-0 items-center"
                        >
                          <span
                            className="h-2 w-2 rounded-full bg-[#E23744] animate-kb-live-dot sm:hidden"
                            aria-hidden="true"
                          />
                          <span className="hidden rounded bg-[#FEF1F2] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#D92D3A] sm:inline">
                            Live
                          </span>
                        </span>
                      )}
                      {row.qualified && (
                        <span
                          title="Qualified for semi-finals"
                          aria-label="Qualified for semi-finals"
                          className="rounded bg-[#0D5C3E]/12 px-1.5 py-0.5 text-[10px] font-bold text-[#0D5C3E]"
                        >
                          Q
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                    {row.played}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-xs font-bold tabular-nums text-[#0D5C3E]">
                    {row.won}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#5E636E]">
                    {row.lost}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-xs tabular-nums text-[#3F434A]">
                    {row.nrr >= 0 ? `+${row.nrr.toFixed(2)}` : row.nrr.toFixed(2)}
                  </td>
                  <td className="py-2.5 pl-2 pr-4 text-right font-mono text-[13px] font-extrabold tabular-nums text-[#1C1C1C] sm:pr-2">
                    {row.points}
                  </td>
                  <td className="hidden px-4 py-2.5 text-right sm:table-cell sm:px-5">
                    {row.form.length === 0 ? (
                      <span className="font-mono text-[11px] text-[#5F6672]">-</span>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        {row.form.slice(-5).map((res, idx) => (
                          <span
                            key={`${row.team}-f-${idx}`}
                            title={res === 'W' ? 'Win' : res === 'L' ? 'Loss' : 'Tie'}
                            aria-label={res === 'W' ? 'Win' : res === 'L' ? 'Loss' : 'Tie'}
                            className={`inline-flex h-5 w-5 items-center justify-center rounded font-mono text-[10px] font-bold ${
                              res === 'W'
                                ? 'bg-[#0D5C3E] text-white'
                                : res === 'L'
                                ? 'bg-[#D92D3A] text-white'
                                : 'bg-[#F59E0B] text-[#1A1D21]'
                            }`}
                          >
                            {res}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function TournamentView({ tournament, liveTeams = [] }: TournamentViewProps) {
  const [stageFilter, setStageFilter] = useState<FixtureFilter>('all');

  const filteredFixtures = useMemo(() => {
    if (!tournament) return [];
    if (stageFilter === 'all') return tournament.fixtures;
    if (stageFilter === 'knockout') {
      return tournament.fixtures.filter((f) => f.stage === 'semis' || f.stage === 'final');
    }
    return tournament.fixtures.filter((f) => f.stage === 'group' && f.group === stageFilter);
  }, [tournament, stageFilter]);

  if (!tournament) {
    return (
      <div role="status" aria-label="Loading tournament" className="kb-sheet p-5">
        <div className="h-5 w-48 animate-pulse rounded-lg bg-[#ECECEF]" />
        <div className="mt-4 space-y-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-[#F4F4F6]" />
          ))}
        </div>
      </div>
    );
  }

  const completedCount = tournament.fixtures.filter((f) => f.status === 'completed').length;
  const trophyCounts = getTrophyCounts(tournament.pastChampions);
  const sf1 = tournament.fixtures.find((f) => f.stage === 'semis' && f.order === 7);
  const sf2 = tournament.fixtures.find((f) => f.stage === 'semis' && f.order === 8);
  const finalFix = tournament.fixtures.find((f) => f.stage === 'final');

  const stageSteps = [
    {
      key: 'group',
      label: 'Group Stage',
      state:
        tournament.stage === 'group'
          ? 'live'
          : 'done',
    },
    {
      key: 'semis',
      label: 'Semi-Finals',
      state:
        tournament.stage === 'semis'
          ? 'live'
          : tournament.stage === 'final' || tournament.stage === 'completed'
          ? 'done'
          : 'next',
    },
    {
      key: 'final',
      label: 'Final',
      state:
        tournament.stage === 'final'
          ? 'live'
          : tournament.stage === 'completed'
          ? 'done'
          : 'next',
    },
  ] as const;

  return (
    <div className="animate-kb-view space-y-4">
      {/* Header & Live Stage Stepper */}
      <section className="kb-sheet p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy size={18} weight="duotone" className="text-[#0D5C3E]" aria-hidden="true" />
            <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">
              {tournament.name}, Season {tournament.season}
            </h3>
          </div>
          <span className="font-mono text-xs font-bold tabular-nums text-[#0D5C3E]">
            {completedCount}/{tournament.fixtures.length} played
          </span>
        </div>

        <ol className="mt-3 flex items-center gap-1.5" aria-label="Tournament stages">
          {stageSteps.map((stage, sIdx) => {
            const isDone = stage.state === 'done';
            const isLive = stage.state === 'live';
            const shortLabel =
              stage.key === 'group' ? 'Groups' : stage.key === 'semis' ? 'Semis' : 'Final';
            return (
              <li
                key={stage.key}
                className={`flex min-w-0 items-center ${sIdx < stageSteps.length - 1 ? 'flex-1' : 'shrink-0'}`}
              >
                <div
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold sm:px-3 sm:text-xs ${
                    isLive
                      ? 'bg-[#0B1F17] text-white'
                      : isDone
                      ? 'bg-[#EFF8F3] text-[#0D5C3E]'
                      : 'bg-[#F4F4F6] text-[#696969]'
                  }`}
                >
                  {isDone && <CheckCircle size={12} weight="fill" aria-hidden="true" />}
                  {isLive && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[#E23744] animate-kb-live-dot" aria-hidden="true" />
                  )}
                  <span className="whitespace-nowrap">
                    <span className="sm:hidden">{shortLabel}</span>
                    <span className="hidden sm:inline">{stage.label}</span>
                  </span>
                </div>
                {sIdx < stageSteps.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`mx-2 h-0.5 flex-1 rounded-full ${isDone ? 'bg-[#0D5C3E]/40' : 'bg-black/10'}`}
                  />
                )}
              </li>
            );
          })}
        </ol>

        {tournament.champion && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3 text-[#92400E]">
            <div className="flex items-center gap-2.5">
              <Crown size={20} weight="fill" className="text-[#D97706]" aria-hidden="true" />
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider">
                  Season {tournament.season} Champion
                </div>
                <div className="text-sm font-extrabold text-[#1C1C1C]">
                  {tournament.champion} lifted the trophy
                </div>
              </div>
            </div>
            <span className="text-xs font-semibold">Next season starts soon</span>
          </div>
        )}
      </section>

      {/* Group A & Group B Points Tables (side-by-side at xl so columns never scroll at 1024px) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <GroupTable title="Group A Points Table" rows={tournament.groupAStandings} liveTeams={liveTeams} />
        <GroupTable title="Group B Points Table" rows={tournament.groupBStandings} liveTeams={liveTeams} />
      </div>

      {/* Knockout Bracket (exact center-aligned SF1 / SF2 -> Final on sm+) */}
      <section className="kb-sheet p-4 sm:p-5">
        <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">Knockout Bracket</h3>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_14px_14px_1fr] sm:gap-0">
          {sf1 && (
            <div className="sm:col-start-1 sm:row-start-1 sm:pb-1.5">
              <div
                className={`rounded-xl border p-3 ${
                  sf1.status === 'live'
                    ? 'border-[#0D5C3E] bg-[#EFF8F3]'
                    : 'border-black/12 bg-[#F8F8FA]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#696969]">
                  <span>{sf1.stageLabel}</span>
                  {sf1.status === 'live' && (
                    <span className="rounded bg-[#E23744] px-1.5 py-0.5 text-[9px] text-white">
                      Live
                    </span>
                  )}
                </div>
                <div className="mt-1.5 space-y-1 text-xs">
                  <div
                    className={`flex items-center justify-between gap-2 ${
                      sf1.result && sf1.result.winner !== sf1.teamA
                        ? 'font-medium text-[#5F6672]'
                        : 'font-extrabold text-[#1C1C1C]'
                    }`}
                  >
                    <span>{sf1.teamA ?? sf1.placeholderA}</span>
                    {sf1.result && (
                      <span className="font-mono text-[11px] font-semibold tabular-nums">
                        {sf1.result.teamARuns}/{sf1.result.teamAWickets}{' '}
                        <span className="font-normal text-[#5F6672]">({formatOvers(sf1.result.teamALegalBalls)})</span>
                      </span>
                    )}
                  </div>
                  <div
                    className={`flex items-center justify-between gap-2 ${
                      sf1.result && sf1.result.winner !== sf1.teamB
                        ? 'font-medium text-[#5F6672]'
                        : 'font-extrabold text-[#1C1C1C]'
                    }`}
                  >
                    <span>{sf1.teamB ?? sf1.placeholderB}</span>
                    {sf1.result && (
                      <span className="font-mono text-[11px] font-semibold tabular-nums">
                        {sf1.result.teamBRuns}/{sf1.result.teamBWickets}{' '}
                        <span className="font-normal text-[#5F6672]">({formatOvers(sf1.result.teamBLegalBalls)})</span>
                      </span>
                    )}
                  </div>
                </div>
                <div className="mt-1.5 text-[11px] font-medium text-[#0D5C3E]">
                  {sf1.result ? sf1.result.summary : sf1.venue}
                </div>
              </div>
            </div>
          )}

          {sf1 && (
            <div className="hidden sm:col-start-2 sm:row-start-1 sm:flex sm:items-end" aria-hidden="true">
              <div
                className={`h-1/2 w-full rounded-tr-[4px] border-r-2 border-t-2 ${
                  sf1.result ? 'border-[#0D5C3E]' : 'border-black/20'
                }`}
              />
            </div>
          )}

          {sf2 && (
            <div className="sm:col-start-1 sm:row-start-2 sm:pt-1.5">
              <div
                className={`rounded-xl border p-3 ${
                  sf2.status === 'live'
                    ? 'border-[#0D5C3E] bg-[#EFF8F3]'
                    : 'border-black/12 bg-[#F8F8FA]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#696969]">
                  <span>{sf2.stageLabel}</span>
                  {sf2.status === 'live' && (
                    <span className="rounded bg-[#E23744] px-1.5 py-0.5 text-[9px] text-white">
                      Live
                    </span>
                  )}
                </div>
                <div className="mt-1.5 space-y-1 text-xs">
                  <div
                    className={`flex items-center justify-between gap-2 ${
                      sf2.result && sf2.result.winner !== sf2.teamA
                        ? 'font-medium text-[#5F6672]'
                        : 'font-extrabold text-[#1C1C1C]'
                    }`}
                  >
                    <span>{sf2.teamA ?? sf2.placeholderA}</span>
                    {sf2.result && (
                      <span className="font-mono text-[11px] font-semibold tabular-nums">
                        {sf2.result.teamARuns}/{sf2.result.teamAWickets}{' '}
                        <span className="font-normal text-[#5F6672]">({formatOvers(sf2.result.teamALegalBalls)})</span>
                      </span>
                    )}
                  </div>
                  <div
                    className={`flex items-center justify-between gap-2 ${
                      sf2.result && sf2.result.winner !== sf2.teamB
                        ? 'font-medium text-[#5F6672]'
                        : 'font-extrabold text-[#1C1C1C]'
                    }`}
                  >
                    <span>{sf2.teamB ?? sf2.placeholderB}</span>
                    {sf2.result && (
                      <span className="font-mono text-[11px] font-semibold tabular-nums">
                        {sf2.result.teamBRuns}/{sf2.result.teamBWickets}{' '}
                        <span className="font-normal text-[#5F6672]">({formatOvers(sf2.result.teamBLegalBalls)})</span>
                      </span>
                    )}
                  </div>
                </div>
                <div className="mt-1.5 text-[11px] font-medium text-[#0D5C3E]">
                  {sf2.result ? sf2.result.summary : sf2.venue}
                </div>
              </div>
            </div>
          )}

          {sf2 && (
            <div className="hidden sm:col-start-2 sm:row-start-2 sm:flex sm:items-start" aria-hidden="true">
              <div
                className={`h-1/2 w-full rounded-br-[4px] border-b-2 border-r-2 ${
                  sf2.result ? 'border-[#0D5C3E]' : 'border-black/20'
                }`}
              />
            </div>
          )}

          {/* Shared stem turns emerald as soon as either semi-final completes */}
          {(sf1 || sf2) && (
            <div
              className="hidden sm:col-start-3 sm:row-start-1 sm:row-span-2 sm:flex sm:items-center"
              aria-hidden="true"
            >
              <div
                className={`h-[2px] w-full ${
                  sf1?.result || sf2?.result ? 'bg-[#0D5C3E]' : 'bg-black/20'
                }`}
              />
            </div>
          )}

          {finalFix && (
            <div
              className={`rounded-xl border p-3.5 sm:col-start-4 sm:row-start-1 sm:row-span-2 sm:self-center ${
                finalFix.status === 'live'
                  ? 'border-[#0D5C3E] bg-[#EFF8F3]'
                  : 'border-[#FDE68A] bg-[#FFFBEB]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#92400E]">
                <span className="inline-flex items-center gap-1">
                  <Crown size={12} weight="fill" aria-hidden="true" />
                  {finalFix.stageLabel}
                </span>
                {finalFix.status === 'live' && (
                  <span className="rounded bg-[#E23744] px-1.5 py-0.5 text-[9px] text-white">
                    Live
                  </span>
                )}
              </div>
              <div className="mt-2 space-y-1 text-xs">
                <div
                  className={`flex items-center justify-between gap-2 ${
                    finalFix.result && finalFix.result.winner !== finalFix.teamA
                      ? 'font-medium text-[#5F6672]'
                      : 'font-extrabold text-[#1C1C1C]'
                  }`}
                >
                  <span>{finalFix.teamA ?? finalFix.placeholderA}</span>
                  {finalFix.result && (
                    <span className="font-mono text-[11px] font-semibold tabular-nums">
                      {finalFix.result.teamARuns}/{finalFix.result.teamAWickets}{' '}
                      <span className="font-normal text-[#5F6672]">({formatOvers(finalFix.result.teamALegalBalls)})</span>
                    </span>
                  )}
                </div>
                <div
                  className={`flex items-center justify-between gap-2 ${
                    finalFix.result && finalFix.result.winner !== finalFix.teamB
                      ? 'font-medium text-[#5F6672]'
                      : 'font-extrabold text-[#1C1C1C]'
                  }`}
                >
                  <span>{finalFix.teamB ?? finalFix.placeholderB}</span>
                  {finalFix.result && (
                    <span className="font-mono text-[11px] font-semibold tabular-nums">
                      {finalFix.result.teamBRuns}/{finalFix.result.teamBWickets}{' '}
                      <span className="font-normal text-[#5F6672]">({formatOvers(finalFix.result.teamBLegalBalls)})</span>
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-2 text-[11px] font-semibold text-[#0D5C3E]">
                {finalFix.result ? finalFix.result.summary : finalFix.venue}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Past Champions Hall */}
      {tournament.pastChampions.length > 0 && (
        <section className="kb-sheet p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">Past Champions</h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-[#9A5B00]">
              {Object.entries(trophyCounts)
                .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                .map(([team, count]) => (
                <span key={team} className="inline-flex items-center gap-1 tabular-nums">
                  <Crown size={12} weight="fill" aria-hidden="true" />
                  {team} {count}
                </span>
              ))}
            </div>
          </div>
          <ul className="mt-2.5 divide-y divide-black/10 text-xs">
            {tournament.pastChampions.slice(0, 6).map((item) => (
              <li
                key={`champ-s${item.season}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span className="font-bold text-[#1C1C1C]">
                  Season {item.season}: {item.champion}
                </span>
                <span className="text-[#696969]">
                  beat {item.runnerUp} ({item.summary})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Fixtures & Results */}
      <section className="kb-sheet overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/12 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2">
            <CalendarBlank size={16} weight="duotone" className="text-[#0D5C3E]" aria-hidden="true" />
            <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">
              Fixtures & Results
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter fixtures">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'A', label: 'Group A' },
                { key: 'B', label: 'Group B' },
                { key: 'knockout', label: 'Knockouts' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={stageFilter === opt.key}
                onClick={() => setStageFilter(opt.key)}
                className={`min-h-[36px] rounded-lg px-3 text-[11px] font-bold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] ${
                  stageFilter === opt.key
                    ? 'bg-[#0B1F17] text-white'
                    : 'bg-[#F4F4F6] text-[#4A515D] hover:text-[#1A1D21]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <ul className="divide-y divide-black/10">
          {filteredFixtures.map((fix) => (
            <li
              key={fix.id}
              className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5 ${
                fix.status === 'live' ? 'bg-[#EFF8F3]' : 'hover:bg-[#FAFAFC]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#696969]">
                    {fix.stageLabel}
                  </span>
                  <span className="text-[11px] text-[#696969]">{fix.venue}</span>
                  {fix.status === 'live' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#E23744] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                      <span className="h-1.5 w-1.5 rounded-full bg-white animate-kb-live-dot" aria-hidden="true" />
                      Live
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[13px] font-extrabold text-[#1C1C1C]">
                  {fix.teamA ?? fix.placeholderA} vs {fix.teamB ?? fix.placeholderB}
                </div>
                {fix.result && (
                  <div className="mt-0.5 font-mono text-[11px] text-[#5E636E]">
                    {getTeamShort(fix.result.teamA)} {fix.result.teamARuns}/{fix.result.teamAWickets} (
                    {formatOvers(fix.result.teamALegalBalls)}), {getTeamShort(fix.result.teamB)}{' '}
                    {fix.result.teamBRuns}/{fix.result.teamBWickets} (
                    {formatOvers(fix.result.teamBLegalBalls)})
                  </div>
                )}
              </div>
              <span
                className={`text-xs font-semibold ${
                  fix.status === 'live'
                    ? 'text-[#0D5C3E]'
                    : fix.status === 'completed'
                    ? 'text-[#3F434A]'
                    : 'text-[#696969]'
                }`}
              >
                {fix.result ? fix.result.summary : fix.status === 'live' ? 'In progress' : 'Upcoming'}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
