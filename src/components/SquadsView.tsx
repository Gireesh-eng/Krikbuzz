import { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Users } from '@phosphor-icons/react';
import { formatOvers } from '../shared/cricket';
import { resolveTeamRoster, type PlayerRole } from '../shared/teams';
import type { BallRecord, MatchContext } from '../shared/types';

interface SquadsViewProps {
  context: MatchContext | null;
  allBalls: BallRecord[];
  teamA?: string;
  teamB?: string;
}

interface PlayerMatchLine {
  battingStatus: 'striker' | 'crease' | 'out' | 'yet';
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  dismissal: string | null;
  wickets: number;
  runsConceded: number;
  legalBalls: number;
  overs: string;
}

const ROLE_BADGE_CLASS: Record<PlayerRole, string> = {
  BAT: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  WK: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  AR: 'bg-[#EFF8F3] text-[#0D5C3E] border-[#BBF7D0]',
  BOWL: 'bg-[#F4F4F6] text-[#3F434A] border-black/12',
};

export function SquadsView({
  context,
  allBalls,
  teamA = 'India',
  teamB = 'Pakistan',
}: SquadsViewProps) {
  const [selectedTeam, setSelectedTeam] = useState<string>(teamA);

  // When tournament rotates to a new matchup, reset selector to the new batting-first team
  useEffect(() => {
    if (selectedTeam !== teamA && selectedTeam !== teamB) {
      setSelectedTeam(teamA);
    }
  }, [teamA, teamB, selectedTeam]);

  const activeTeam = selectedTeam === teamB ? teamB : teamA;
  const roster = resolveTeamRoster(activeTeam);

  const playerLines = useMemo(() => {
    const map = new Map<string, PlayerMatchLine>();
    const ensure = (key: string): PlayerMatchLine => {
      let existing = map.get(key);
      if (!existing) {
        existing = {
          battingStatus: 'yet',
          runs: 0,
          ballsFaced: 0,
          fours: 0,
          sixes: 0,
          dismissal: null,
          wickets: 0,
          runsConceded: 0,
          legalBalls: 0,
          overs: '0.0',
        };
        map.set(key, existing);
      }
      return existing;
    };

    const sorted = [...allBalls].sort((a, b) => a.seq - b.seq);
    for (const ball of sorted) {
      const batTeam = ball.innings === 1 ? teamA : teamB;
      const bowlTeam = ball.innings === 1 ? teamB : teamA;

      const bat = ensure(`${batTeam}:${ball.batter}`);
      if (bat.battingStatus === 'yet') bat.battingStatus = 'crease';
      bat.runs += ball.runsBatter;
      if (ball.extraType !== 'wide') bat.ballsFaced += 1;
      if (ball.runsBatter === 4) bat.fours += 1;
      if (ball.runsBatter === 6) bat.sixes += 1;
      if (ball.isWicket) {
        bat.battingStatus = 'out';
        bat.dismissal =
          ball.wicketType === 'run out'
            ? 'run out'
            : `${ball.wicketType || 'out'} b ${ball.bowler}`;
      }

      const bowl = ensure(`${bowlTeam}:${ball.bowler}`);
      const charged = ball.extraType === 'bye' || ball.extraType === 'leg-bye' ? 0 : ball.totalRuns;
      bowl.runsConceded += charged;
      if (ball.isLegal) bowl.legalBalls += 1;
      if (ball.isWicket && ball.wicketType !== 'run out') bowl.wickets += 1;
      bowl.overs = formatOvers(bowl.legalBalls);
    }

    if (context?.currentStriker) {
      const batTeam = context.scoreboard.innings === 1 ? teamA : teamB;
      const striker = ensure(`${batTeam}:${context.currentStriker.name}`);
      if (striker.battingStatus !== 'out') striker.battingStatus = 'striker';
    }
    if (context?.currentNonStriker) {
      const batTeam = context.scoreboard.innings === 1 ? teamA : teamB;
      const nonStriker = ensure(`${batTeam}:${context.currentNonStriker.name}`);
      if (nonStriker.battingStatus === 'yet') nonStriker.battingStatus = 'crease';
    }

    return map;
  }, [allBalls, context, teamA, teamB]);

  const squad = roster.players;
  const battingFirst = activeTeam === teamA;
  const activeCount = squad.filter((p) => {
    const line = playerLines.get(`${activeTeam}:${p.name}`);
    return line && (line.battingStatus !== 'yet' || line.legalBalls > 0 || line.runsConceded > 0);
  }).length;

  return (
    <div className="animate-kb-view space-y-4">
      {/* Compact Team Switcher matching Scorecard innings switcher */}
      <div
        className="grid w-full grid-cols-2 rounded-xl bg-[#EAEAEF] p-1 sm:inline-grid sm:w-auto sm:min-w-[300px]"
        role="tablist"
        aria-label="Squad selector"
      >
        {[teamA, teamB].map((team) => {
          const active = activeTeam === team;
          return (
            <button
              key={team}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedTeam(team)}
              className={`min-h-[40px] rounded-[9px] px-3 text-xs font-bold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] ${
                active
                  ? 'bg-white text-[#1A1D21] shadow-[0_2px_6px_rgba(16,24,32,0.08)]'
                  : 'text-[#4A515D] hover:text-[#1A1D21]'
              }`}
            >
              {team}
            </button>
          );
        })}
      </div>

      {/* Squad Card */}
      <section className="kb-sheet overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/12 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2">
            <Users size={17} weight="duotone" className="text-[#0D5C3E]" aria-hidden="true" />
            <h3 className="font-display text-sm font-extrabold text-[#1C1C1C]">
              {activeTeam} Playing 11
            </h3>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D5C3E]">
            <ShieldCheck size={14} weight="fill" aria-hidden="true" />
            {activeCount}/11 in action, {battingFirst ? 'Bat 1st' : 'Chase'}
          </span>
        </div>

        <ul className="divide-y divide-black/10">
          {squad.map((player, index) => {
            const line = playerLines.get(`${activeTeam}:${player.name}`);
            const hasBatted = line && line.battingStatus !== 'yet';
            const hasBowled = line && (line.legalBalls > 0 || line.runsConceded > 0);
            const isStriker = line?.battingStatus === 'striker';

            return (
              <li
                key={player.name}
                className={`flex items-center justify-between gap-3 px-4 py-3 sm:px-5 ${
                  isStriker ? 'bg-[#EFF8F3]' : 'hover:bg-[#FAFAFC]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F4F4F6] font-mono text-[11px] font-bold text-[#5E636E] tabular-nums">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[13px] font-bold text-[#1C1C1C]">
                        {player.name}
                        {isStriker && <span className="text-[#0D5C3E]">*</span>}
                      </span>
                      {player.isCaptain && (
                        <span className="rounded bg-[#0B1F17] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#74E0A8]">
                          C
                        </span>
                      )}
                      {player.isWicketKeeper && (
                        <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#92400E]">
                          WK
                        </span>
                      )}
                      {!(player.isWicketKeeper && player.role === 'WK') && (
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${ROLE_BADGE_CLASS[player.role]}`}
                        >
                          {player.role}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[#696969]">
                      {player.roleLabel}, {player.battingStyle}
                      {player.bowlingStyle ? `, ${player.bowlingStyle}` : ''}
                    </div>
                  </div>
                </div>

                {/* Live match contribution */}
                <div className="shrink-0 text-right">
                  {hasBatted && line && (
                    <div className="font-mono text-xs font-bold tabular-nums text-[#1C1C1C]">
                      {line.runs}
                      <span className="font-normal text-[#696969]">({line.ballsFaced})</span>
                      {line.battingStatus === 'out' ? (
                        <span className="ml-1.5 text-[10px] font-semibold text-[#E23744]">Out</span>
                      ) : (
                        <span className="ml-1.5 text-[10px] font-semibold text-[#0D5C3E]">
                          {isStriker ? 'Batting' : 'Not out'}
                        </span>
                      )}
                    </div>
                  )}
                  {hasBowled && line && (
                    <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#3F434A]">
                      <strong className="font-bold text-[#0D5C3E]">
                        {line.wickets}/{line.runsConceded}
                      </strong>{' '}
                      <span className="text-[#696969]">({line.overs} ov)</span>
                    </div>
                  )}
                  {!hasBatted && !hasBowled && (
                    <span className="text-[11px] font-medium text-[#5F6672]">
                      {context?.status === 'completed' ||
                      (activeTeam === teamA &&
                        (context?.status === 'innings_break' || (context?.scoreboard.innings ?? 1) === 2))
                        ? 'Did not bat'
                        : 'Yet to bat'}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
