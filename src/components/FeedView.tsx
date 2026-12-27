import React, { useMemo, useState } from 'react';
import { CaretDown } from '@phosphor-icons/react';
import { formatBallBadge, formatBallOverLabel } from '../shared/cricket';
import type { BallRecord, InningsSummary } from '../shared/types';

type FeedFilter = 'all' | 'wickets' | 'boundaries';

interface FeedViewProps {
  balls: BallRecord[];
  inningsSummaries: InningsSummary[];
  loading: boolean;
  rightHeaderSlot?: React.ReactNode;
}

function outcomeStampStyle(ball: BallRecord): string {
  if (ball.isWicket) return 'bg-[#E23744] text-white';
  if (ball.runsBatter === 6) return 'bg-[#2563EB] text-white';
  if (ball.runsBatter === 4) return 'bg-[#D97706] text-white';
  if (ball.extraType === 'wide' || ball.extraType === 'no-ball') return 'bg-[#EFEFF2] text-[#3F434A]';
  if (ball.totalRuns === 0) return 'bg-[#EEF0F3] text-[#4A515D]';
  return 'bg-[#E7F4ED] text-[#0D5C3E]';
}

function outcomeAriaLabel(ball: BallRecord): string {
  if (ball.isWicket) return 'Wicket';
  if (ball.extraType === 'wide') return `${ball.totalRuns} wide`;
  if (ball.extraType === 'no-ball') return `${ball.totalRuns} no ball`;
  if (ball.totalRuns === 0) return 'Dot ball';
  return `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}`;
}

const FILTER_OPTIONS: Array<{ key: FeedFilter; label: string }> = [
  { key: 'all', label: 'All balls' },
  { key: 'boundaries', label: '4s & 6s' },
  { key: 'wickets', label: 'Wickets' },
];

export function FeedView({ balls, inningsSummaries, loading, rightHeaderSlot }: FeedViewProps) {
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [expandedSummaryInn, setExpandedSummaryInn] = useState<number | null>(null);
  const hasInn2 = balls.some((b) => b.innings === 2);

  const orderedDesc = useMemo(() => {
    const desc = [...balls].sort((a, b) => b.seq - a.seq);
    if (filter === 'wickets') return desc.filter((b) => b.isWicket);
    if (filter === 'boundaries') return desc.filter((b) => b.runsBatter === 4 || b.runsBatter === 6);
    return desc;
  }, [balls, filter]);

  const overTotalsMap = useMemo(() => {
    const map = new Map<string, { runs: number; wickets: number; bowler: string }>();
    for (const b of balls) {
      const key = `${b.innings}-${b.over}`;
      const existing = map.get(key) ?? { runs: 0, wickets: 0, bowler: b.bowler };
      existing.runs += b.totalRuns;
      if (b.isWicket) existing.wickets += 1;
      existing.bowler = b.bowler;
      map.set(key, existing);
    }
    return map;
  }, [balls]);

  if (loading && balls.length === 0) {
    return (
      <div className="kb-sheet p-5 space-y-4">
        <div className="h-6 w-36 animate-pulse rounded-lg bg-[#ECECEF]" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex gap-3.5 border-t border-black/10 pt-4">
            <div className="h-8 w-8 shrink-0 animate-pulse rounded-lg bg-[#ECECEF]" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-3/4 animate-pulse rounded bg-[#ECECEF]" />
              <div className="h-3 w-1/3 animate-pulse rounded bg-[#F4F4F6]" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="animate-kb-view space-y-4">
      {/* Collapsible Innings Summary Highlight Cards (compact once 2nd innings begins so live balls stay above the fold) */}
      {inningsSummaries.map((summary) => {
        const defaultExpanded = !hasInn2 && summary.innings === 1;
        const isExpanded = expandedSummaryInn === summary.innings || (expandedSummaryInn === null && defaultExpanded);
        return (
          <article
            key={`summary-${summary.innings}`}
            className="overflow-hidden rounded-[14px] border border-[#C6E3D2] bg-[#EFF8F3] shadow-[0_1px_4px_-2px_rgba(13,92,62,0.08)]"
          >
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() =>
                setExpandedSummaryInn((prev) => (prev === summary.innings || isExpanded ? -1 : summary.innings))
              }
              className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-[#E4F3EA] sm:px-5"
            >
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="shrink-0 font-display text-xs font-extrabold tracking-[-0.015em] text-[#0B3A27] sm:text-sm">
                  Innings {summary.innings} Summary
                </h2>
                {!isExpanded && summary.highlights[0] && (
                  <>
                    <span className="hidden truncate text-[11px] font-medium text-[#2E5742] sm:inline">
                      {summary.highlights[0]}
                    </span>
                    <span className="shrink-0 text-[11px] font-semibold text-[#2E5742] sm:hidden">
                      {summary.highlights.length}{' '}
                      {summary.highlights.length === 1 ? 'highlight' : 'highlights'}
                    </span>
                  </>
                )}
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-[#0D5C3E]">
                {isExpanded ? 'Hide' : 'Key takeaways'}
                <CaretDown
                  size={13}
                  weight="bold"
                  className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </span>
            </button>
            {isExpanded && (
              <ol className="space-y-1.5 border-t border-[#D6EBDE] px-4 py-3 text-[13px] leading-relaxed text-[#1E3328] sm:px-5">
                {summary.highlights.map((line, idx) => (
                  <li key={idx} className="flex gap-2.5">
                    <span className="mt-0.5 shrink-0 font-mono text-[11px] font-bold tabular-nums text-[#0D5C3E]">
                      0{idx + 1}
                    </span>
                    <span className="min-w-0 flex-1 break-words">{line}</span>
                  </li>
                ))}
              </ol>
            )}
          </article>
        );
      })}

      {/* Sushi floating filter chips row */}
      <div className="flex items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter commentary feed"
          className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(opt.key)}
                className={`kb-chip ${active ? 'kb-chip-active' : ''}`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <span className="font-mono text-xs font-medium tabular-nums text-[#5F6672]">
            {orderedDesc.length} balls
          </span>
          {rightHeaderSlot}
        </div>
      </div>

      {/* Ball-by-ball card sheet */}
      <section aria-label="Ball-by-ball commentary" className="kb-sheet overflow-clip">
        {orderedDesc.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-bold text-[#1C1C1C]">
              {balls.length === 0
                ? 'Waiting for the first ball'
                : `No ${filter === 'wickets' ? 'wickets' : 'boundaries'} yet`}
            </p>
            <p className="mt-1 text-xs text-[#696969]">
              {balls.length === 0
                ? 'Live commentary will appear here ball by ball.'
                : 'Tap All balls to view the full timeline.'}
            </p>
          </div>
        ) : (
          <ol className="divide-y divide-black/10" data-testid="ball-feed">
            {orderedDesc.map((ball, idx) => {
              const prev = orderedDesc[idx - 1];
              const isNewOverBoundary =
                filter === 'all' &&
                prev &&
                (prev.innings !== ball.innings || prev.over !== ball.over);
              const overDisplay = formatBallOverLabel(ball);
              const cleanCommentary = ball.commentary.replace(/^\d+\.\d+\s+/, '');

              const overTotal = overTotalsMap.get(`${ball.innings}-${ball.over}`);
              const rowAccent = ball.isWicket
                ? 'border-l-[3px] border-l-[#E23744] bg-[#FFF1F2]/75'
                : ball.runsBatter === 6
                ? 'border-l-[3px] border-l-[#2563EB] hover:bg-[#FAFAFC]'
                : ball.runsBatter === 4
                ? 'border-l-[3px] border-l-[#D97706] hover:bg-[#FAFAFC]'
                : 'border-l-[3px] border-l-transparent hover:bg-[#FAFAFC]';

              return (
                <React.Fragment key={ball.seq}>
                  {isNewOverBoundary && (
                    <li className="flex flex-wrap items-center justify-between gap-2 bg-[#F4F6F5] px-4 py-2 text-xs sm:px-5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-bold text-[#1C1C1C]">
                          End of Over {ball.over}
                        </span>
                        {overTotal && (
                          <span className="font-mono text-[11px] font-semibold tabular-nums text-[#4A515D]">
                            {overTotal.runs} {overTotal.runs === 1 ? 'run' : 'runs'}
                            {overTotal.wickets > 0
                              ? `, ${overTotal.wickets} ${overTotal.wickets === 1 ? 'wkt' : 'wkts'}`
                              : ''}
                          </span>
                        )}
                        {overTotal?.bowler && (
                          <span className="hidden text-[11px] text-[#5F6672] sm:inline">
                            {overTotal.bowler}
                          </span>
                        )}
                      </div>
                      <span className="font-mono font-bold tabular-nums text-[#0D5C3E]">
                        {ball.scoreboard.battingTeam} {ball.scoreboard.runs}/{ball.scoreboard.wickets}
                      </span>
                    </li>
                  )}
                  <li
                    className={`grid grid-cols-[44px_1fr] items-start gap-3 px-4 py-3 transition-colors sm:grid-cols-[52px_1fr] sm:px-5 ${rowAccent}`}
                  >
                    <div className="flex flex-col items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-[#5F6672]">
                        {overDisplay}
                      </span>
                      <span
                        aria-label={outcomeAriaLabel(ball)}
                        className={`inline-flex h-7 min-w-[30px] items-center justify-center rounded-lg px-1.5 font-mono text-xs font-bold tabular-nums ${outcomeStampStyle(ball)}`}
                      >
                        {formatBallBadge(ball)}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <p className="text-[14px] leading-[1.52] text-[#1C1C1C]">
                        {cleanCommentary}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#5E636E]">
                        <span className="font-medium text-[#3F434A]">
                          {ball.bowler} to {ball.batter}
                        </span>
                        <span className="font-mono tabular-nums text-[#4A515D]">
                          {ball.scoreboard.runs}/{ball.scoreboard.wickets}
                        </span>
                      </div>
                    </div>
                  </li>
                </React.Fragment>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
