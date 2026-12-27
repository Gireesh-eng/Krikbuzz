import { answerMatchQuestionDeterministically, formatOvers } from './cricket';
import { ALL_TEAMS, TEAM_ROSTERS, type TeamName } from './teams';
import {
  computeTournamentLeaders,
  getTrophyCounts,
  type ArchivedFixtureResult,
  type ArchivedSeasonRecords,
  type ArchivedStandingRow,
  type TournamentState,
} from './tournament';
import type { BallRecord, MatchContext } from './types';

export type AskScope = 'match' | 'season' | 'tournament' | 'clarify';

export interface AskStatItem {
  label: string;
  value: string;
  accent?: 'green' | 'amber' | 'blue' | 'red' | 'neutral';
}

export type AskStructuredSection =
  | {
      type: 'table';
      title?: string;
      columns: string[];
      rows: string[][];
      initialRows?: number;
      highlightCol?: number;
    }
  | {
      type: 'list';
      title?: string;
      items: Array<{ badge?: string; primary: string; secondary?: string }>;
      initialItems?: number;
    }
  | {
      type: 'bullets';
      title?: string;
      items: string[];
    };

export interface AskStructuredContent {
  headline?: string;
  subtitle?: string;
  body?: string;
  stats?: AskStatItem[];
  sections?: AskStructuredSection[];
}

export interface AskResponsePayload {
  answer: string;
  grounded: boolean;
  scope: AskScope;
  clarifyingOptions?: string[];
  structured?: AskStructuredContent;
  source?: 'instant' | 'ai';
}

export function isGenericDeterministicAnswer(result: AskResponsePayload): boolean {
  const a = result.answer;
  return (
    a.includes('does not contain a specific answer') ||
    a.includes('I could not pinpoint that exact')
  );
}

export interface CompactTournamentContext {
  name: string;
  currentSeason: number;
  stage: string;
  trophyCounts: Record<string, number>;
  groupAStandings: Array<{
    team: string;
    played: number;
    won: number;
    lost: number;
    tied: number;
    points: number;
    nrr: number;
    qualified: boolean;
  }>;
  groupBStandings: Array<{
    team: string;
    played: number;
    won: number;
    lost: number;
    tied: number;
    points: number;
    nrr: number;
    qualified: boolean;
  }>;
  fixtures: Array<{
    stageLabel: string;
    venue: string;
    teamA: string | null;
    teamB: string | null;
    teamAScore: string | null;
    teamBScore: string | null;
    winner: string | null;
    status: string;
    summary: string | null;
  }>;
  currentSeasonLeaders: {
    matchesCount: number;
    orangeCap: { name: string; team: string; runs: number; matches: number; hsLabel: string; strikeRate: number } | null;
    purpleCap: { name: string; team: string; wickets: number; matches: number; bestLabel: string; economy: number | null } | null;
    topBatters: Array<{ name: string; team: string; runs: number; matches: number; hsLabel: string; fours: number; sixes: number; strikeRate: number }>;
    topBowlers: Array<{ name: string; team: string; wickets: number; matches: number; bestLabel: string; economy: number | null }>;
  };
  squads: Record<string, { captain: string | null; wicketKeeper: string | null; players: string[] }>;
  pastChampions: Array<{
    season: number;
    champion: string;
    runnerUp: string;
    summary: string;
    orangeCap: { name: string; team: string; runs: number; matches: number; hsLabel: string } | null;
    purpleCap: { name: string; team: string; wickets: number; matches: number; bestLabel: string; economy: number | null } | null;
    topBatters: Array<{ name: string; team: string; runs: number; strikeRate: number }>;
    topBowlers: Array<{ name: string; team: string; wickets: number; economy: number | null }>;
    finalScorecard: ArchivedFixtureResult | null;
    semiFinals: ArchivedFixtureResult[];
    matchResults?: ArchivedFixtureResult[];
    finalStandings?: {
      groupA: ArchivedStandingRow[];
      groupB: ArchivedStandingRow[];
    };
    records: ArchivedSeasonRecords | null;
    hasArchivedPlayerStats: boolean;
    hasFullEventArchive: boolean;
  }>;
}

export function buildCompactTournamentContext(params: {
  tournament: TournamentState;
  liveBalls: BallRecord[];
  liveTeamA: string;
  liveTeamB: string;
  requestedSeasonHint?: number | null;
}): CompactTournamentContext {
  const { tournament, liveBalls, liveTeamA, liveTeamB, requestedSeasonHint = null } = params;
  const leaders = computeTournamentLeaders({
    tournament,
    liveBalls,
    liveTeamA,
    liveTeamB,
    scope: 'season',
  });

  const simplifyStandings = (rows: TournamentState['groupAStandings']) =>
    rows.map((r) => ({
      team: r.team,
      played: r.played,
      won: r.won,
      lost: r.lost,
      tied: r.tied,
      points: r.points,
      nrr: r.nrr,
      qualified: r.qualified,
    }));

  return {
    name: tournament.name,
    currentSeason: tournament.season,
    stage: tournament.stage,
    trophyCounts: getTrophyCounts(tournament.pastChampions),
    groupAStandings: simplifyStandings(tournament.groupAStandings),
    groupBStandings: simplifyStandings(tournament.groupBStandings),
    fixtures: tournament.fixtures.map((f) => ({
      stageLabel: f.stageLabel,
      venue: f.venue,
      teamA: f.teamA ?? f.placeholderA ?? null,
      teamB: f.teamB ?? f.placeholderB ?? null,
      teamAScore: f.result ? `${f.result.teamARuns}/${f.result.teamAWickets} (${formatOvers(f.result.teamALegalBalls)})` : null,
      teamBScore: f.result ? `${f.result.teamBRuns}/${f.result.teamBWickets} (${formatOvers(f.result.teamBLegalBalls)})` : null,
      winner: f.result?.winner ?? null,
      status: f.status,
      summary: f.result?.summary ?? null,
    })),
    currentSeasonLeaders: {
      matchesCount: leaders.matchesCount,
      orangeCap: leaders.orangeCap
        ? {
            name: leaders.orangeCap.name,
            team: leaders.orangeCap.team,
            runs: leaders.orangeCap.runs,
            matches: leaders.orangeCap.matches,
            hsLabel: leaders.orangeCap.hsLabel,
            strikeRate: leaders.orangeCap.strikeRate,
          }
        : null,
      purpleCap: leaders.purpleCap
        ? {
            name: leaders.purpleCap.name,
            team: leaders.purpleCap.team,
            wickets: leaders.purpleCap.wickets,
            matches: leaders.purpleCap.matches,
            bestLabel: leaders.purpleCap.bestLabel,
            economy: leaders.purpleCap.economy,
          }
        : null,
      topBatters: leaders.batters.slice(0, 15).map((b) => ({
        name: b.name,
        team: b.team,
        runs: b.runs,
        matches: b.matches,
        hsLabel: b.hsLabel,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
      })),
      topBowlers: leaders.bowlers.slice(0, 15).map((b) => ({
        name: b.name,
        team: b.team,
        wickets: b.wickets,
        matches: b.matches,
        bestLabel: b.bestLabel,
        economy: b.economy,
      })),
    },
    squads: Object.fromEntries(
      ALL_TEAMS.map((team) => {
        const roster = TEAM_ROSTERS[team];
        const captain = roster.players.find((p) => p.isCaptain)?.name ?? null;
        const wicketKeeper = roster.players.find((p) => p.isWicketKeeper)?.name ?? null;
        return [
          team,
          {
            captain,
            wicketKeeper,
            players: roster.players.map((p) => p.name),
          },
        ];
      })
    ),
    pastChampions: tournament.pastChampions.map((c, idx) => {
      const includeDetails = idx < 6 || c.season === requestedSeasonHint;
      return {
        season: c.season,
        champion: c.champion,
        runnerUp: c.runnerUp,
        summary: c.summary,
        orangeCap: c.orangeCap
          ? {
              name: c.orangeCap.name,
              team: c.orangeCap.team,
              runs: c.orangeCap.runs,
              matches: c.orangeCap.matches,
              hsLabel: c.orangeCap.hsLabel,
            }
          : null,
        purpleCap: c.purpleCap
          ? {
              name: c.purpleCap.name,
              team: c.purpleCap.team,
              wickets: c.purpleCap.wickets,
              matches: c.purpleCap.matches,
              bestLabel: c.purpleCap.bestLabel,
              economy: c.purpleCap.economy,
            }
          : null,
        topBatters: (c.topBatters ?? []).slice(0, 5).map((b) => ({
          name: b.name,
          team: b.team,
          runs: b.runs,
          strikeRate: b.strikeRate,
        })),
        topBowlers: (c.topBowlers ?? []).slice(0, 5).map((b) => ({
          name: b.name,
          team: b.team,
          wickets: b.wickets,
          economy: b.economy,
        })),
        finalScorecard: c.finalScorecard ?? null,
        semiFinals: c.semiFinals ?? [],
        ...(includeDetails && c.matchResults ? { matchResults: c.matchResults } : {}),
        ...(includeDetails && c.finalStandings ? { finalStandings: c.finalStandings } : {}),
        records: c.records ?? null,
        hasArchivedPlayerStats: Boolean(c.orangeCap || c.purpleCap),
        hasFullEventArchive: Boolean(c.finalScorecard || c.records),
      };
    }),
  };
}

const TEAM_ALIAS_PATTERNS: Array<{ team: TeamName; regex: RegExp }> = [
  { team: 'South Africa', regex: /\b(south\s*africa|safrica|proteas?|rsa|sa)\b/i },
  { team: 'New Zealand', regex: /\b(new\s*z(?:ea|e|a)land|newzland|kiwis?|nz)\b/i },
  { team: 'India', regex: /\b(india|indai|ind)\b/i },
  { team: 'Australia', regex: /\b(australia|austraila|austrlia|aussies?|aus)\b/i },
  { team: 'Pakistan', regex: /\b(pakistan|paksitan|pakstan|pak)\b/i },
  { team: 'England', regex: /\b(england|engalnd|englend|eng)\b/i },
];

const SQUASHED_TEAM_NAMES: Array<{ team: TeamName; target: string }> = [
  { team: 'South Africa', target: 'southafrica' },
  { team: 'New Zealand', target: 'newzealand' },
  { team: 'Australia', target: 'australia' },
  { team: 'Pakistan', target: 'pakistan' },
  { team: 'England', target: 'england' },
  { team: 'India', target: 'india' },
];

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

const EXTERNAL_OUT_OF_SCOPE_PATTERNS = [
  /\bworld\s+cup\b/i,
  /\bipl\b/i,
  /\bpsl\b/i,
  /\bbbl\b/i,
  /\bashes\b/i,
  /\bchampions\s+trophy\b/i,
  /\btest\s+match\b/i,
  /\bodi\b/i,
  /\bweather\b/i,
  /\brain(?:ing|fall)?\b/i,
  /\bforecast\b/i,
  /\bbiography\b/i,
  /\bsalary\b/i,
  /\bwife\b/i,
  /\bpresident\b/i,
  /\bstock\b/i,
  /\brecipe\b/i,
  /\b(19|20)\d{2}\b/,
];

function extractMentionedTeams(question: string): TeamName[] {
  const hits: Array<{ team: TeamName; index: number }> = [];
  const seen = new Set<TeamName>();
  for (const { team, regex } of TEAM_ALIAS_PATTERNS) {
    const m = question.match(regex);
    if (m && typeof m.index === 'number') {
      hits.push({ team, index: m.index });
      seen.add(team);
    }
  }

  // Fuzzy pass for typos / missing spaces (e.g. "newzeland", "southafrca", "austraila")
  const tokens = Array.from(question.toLowerCase().matchAll(/[a-z]+/g)).map((m) => ({
    word: m[0],
    index: m.index ?? 0,
  }));
  const candidates: Array<{ word: string; index: number }> = [...tokens];
  for (let i = 0; i < tokens.length - 1; i++) {
    candidates.push({
      word: tokens[i].word + tokens[i + 1].word,
      index: tokens[i].index,
    });
  }
  for (const { word, index } of candidates) {
    if (word.length < 5) continue;
    for (const { team, target } of SQUASHED_TEAM_NAMES) {
      if (seen.has(team)) continue;
      const maxDist = target.length >= 9 ? 2 : 1;
      if (editDistance(word, target) <= maxDist) {
        hits.push({ team, index });
        seen.add(team);
      }
    }
  }

  hits.sort((a, b) => a.index - b.index);
  return hits.map((h) => h.team);
}

export function isStrictAmbiguousQuestion(question: string): boolean {
  const q = question.trim().toLowerCase();
  if (/^(who is |who's |show |tell me )?(the )?(top scorer|highest scorer|most runs)\??$/i.test(q)) {
    return true;
  }
  if (/^(who is |who's |show |tell me )?(the )?(best bowler|top bowler|most wickets)\??$/i.test(q)) {
    return true;
  }
  if (/^(who won|winner|who is the champion|champion|which season)\??$/i.test(q)) {
    return true;
  }
  return false;
}

function extractRequestedSeason(question: string, currentSeason: number | null): number | null {
  const explicit = question.match(/\bseason\s*(\d+)\b|\bs(\d+)\b/i);
  if (explicit) {
    const num = Number(explicit[1] || explicit[2]);
    return Number.isInteger(num) && num > 0 ? num : null;
  }
  if (currentSeason !== null && /\b(last|previous|prev|latest)\s+season\b/i.test(question)) {
    return currentSeason > 1 ? currentSeason - 1 : null;
  }
  if (currentSeason !== null && /\b(first|opening|inaugural)\s+season\b/i.test(question)) {
    return 1;
  }
  return null;
}

function formatList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function isExternalOutOfScope(question: string): boolean {
  return EXTERNAL_OUT_OF_SCOPE_PATTERNS.some((p) => p.test(question));
}

function formatTeamTitles(
  team: TeamName,
  pastChampions: CompactTournamentContext['pastChampions'],
  tournamentName: string
): string {
  const wins = pastChampions
    .filter((c) => c.champion === team)
    .sort((a, b) => a.season - b.season);
  const runnerUps = pastChampions
    .filter((c) => c.runnerUp === team)
    .sort((a, b) => a.season - b.season);

  if (pastChampions.length === 0) {
    return `No seasons of ${tournamentName} have finished yet, so ${team} does not have a title on record.`;
  }

  if (wins.length === 0) {
    const runnerLine =
      runnerUps.length > 0
        ? ` They finished runner-up in ${formatList(runnerUps.map((r) => `Season ${r.season} (lost to ${r.champion})`))}.`
        : '';
    return `${team} has not won a finished season yet across Seasons 1 to ${pastChampions[0].season}.${runnerLine}`;
  }

  const winDetails = wins.map((w) => `Season ${w.season} (beat ${w.runnerUp})`);
  const titleWord = wins.length === 1 ? 'title' : 'titles';
  const runnerSuffix =
    runnerUps.length > 0
      ? ` Runner-up in ${formatList(runnerUps.map((r) => `Season ${r.season}`))}.`
      : '';
  return `${team} has won ${wins.length} ${titleWord}: ${formatList(winDetails)}.${runnerSuffix}`;
}

export function answerQuestionDeterministically(params: {
  question: string;
  context: MatchContext;
  tournament?: TournamentState | null;
  liveBalls?: BallRecord[];
}): AskResponsePayload {
  const { question, context, tournament = null, liveBalls = [] } = params;
  const q = question.trim().toLowerCase();
  const compact =
    tournament
      ? buildCompactTournamentContext({
          tournament,
          liveBalls,
          liveTeamA: context.teamA,
          liveTeamB: context.teamB,
        })
      : null;
  const hasTournament = Boolean(compact);
  const requestedSeason = extractRequestedSeason(q, compact?.currentSeason ?? null);
  const mentionedTeams = extractMentionedTeams(q);

  const sb = context.scoreboard;
  const stageShort = context.title.includes(':') ? context.title.split(':')[0].trim() : context.title;
  const liveSnapshotLine =
    context.status === 'completed' && context.resultText
      ? context.resultText
      : sb.target !== null && sb.runsNeeded !== null && sb.ballsRemaining !== null
      ? `${sb.battingTeam} need ${sb.runsNeeded} runs off ${sb.ballsRemaining} balls to chase ${sb.target}.`
      : `${sb.battingTeam} are ${sb.runs}/${sb.wickets} after ${sb.overs} overs (CRR ${sb.runRate.toFixed(2)}).`;

  const liveQuickChips = [
    'Who is batting now?',
    'Top scorer in this match',
    'Last over summary',
    ...(compact ? ['Points table'] : ['Fall of wickets']),
  ];

  // 0a. Lively, interactive conversational handlers (greetings, banter, thanks, help, live pulse)
  // Guard with !hasStatIntent so "hey who scored highest runs in season1" always routes to stats.
  const hasStatIntent =
    /\b(score|runs?|wickets?|wkts?|overs?|top\s+scorer|best\s+bowler|cap|points?|table|standings?|season\s*\d+|s\d+|final|semi|won|winner|champion|trophy|trophies|titles?|beat|squad|captain|keeper|wk|bowler|batter|sixes?|fours?|boundaries|nrr|crr|rrr|fow|fall\s+of|rate|average|avg|strike\s+rate|economy|econ|partnership|target|crease|batting\s+now|last\s+over|previous\s+over|record|highest|lowest|most|history|past)\b/i.test(
      q
    );
  const startsWithGreeting =
    /^(h+i+|hey+|heya|hiya|hello+|yo+|hola+|namaste|sup|wassup|what'?s\s+up|good\s+(morning|afternoon|evening))\b/i.test(
      q
    );
  const asksHowAreYou =
    /\b(how\s+(are|r)\s+(you|u)|how'?s\s+it\s+going|hows\s+it\s+going|how\s+(you|u)\s+(doin|doing)|you\s+good|what'?s\s+good|how\s+have\s+you\s+been)\b/i.test(
      q
    );
  const hasOtherQuestion =
    !asksHowAreYou &&
    !/what'?s\s+(up|good|happening)/i.test(q) &&
    /\b(what|where|when|who|why|which|explain|define|calculate|capital|tell\s+me)\b/i.test(q);
  if (!hasStatIntent && !isExternalOutOfScope(q) && !hasOtherQuestion && (startsWithGreeting || asksHowAreYou)) {
    const opener = asksHowAreYou
      ? "Doing great and loving the action! Thanks for asking."
      : 'Hey! Welcome to Krikbuzz Live.';
    return {
      answer: `${opener} ${stageShort} (${context.teamA} vs ${context.teamB}) is ${context.status === 'completed' ? 'finished' : 'live'}: ${liveSnapshotLine} What would you like to check?`,
      grounded: true,
      scope: 'match',
      source: 'instant',
      clarifyingOptions: liveQuickChips,
      structured: {
        headline: asksHowAreYou
          ? `Doing great! ${context.teamA} vs ${context.teamB} is ${context.status === 'completed' ? 'final' : 'live'}`
          : `Hey! ${context.teamA} vs ${context.teamB} is ${context.status === 'completed' ? 'final' : 'live'}`,
        subtitle: liveSnapshotLine,
        body: asksHowAreYou
          ? "Loving the action! Thanks for asking."
          : 'Welcome to Krikbuzz Live. Tap any quick question below or ask me anything about the match.',
        stats: [
          { label: sb.battingTeam, value: `${sb.runs}/${sb.wickets} (${sb.overs})`, accent: 'green' },
          ...(sb.runsNeeded !== null && sb.runsNeeded > 0 && sb.ballsRemaining !== null && context.status !== 'completed'
            ? [{ label: 'Equation', value: `${sb.runsNeeded} off ${sb.ballsRemaining}`, accent: 'amber' as const }]
            : [{ label: 'Run Rate', value: sb.runRate.toFixed(2), accent: 'blue' as const }]),
          ...(context.currentStriker
            ? [{ label: 'On Strike', value: `${context.currentStriker.name} ${context.currentStriker.runs}(${context.currentStriker.ballsFaced})`, accent: 'neutral' as const }]
            : []),
        ],
      },
    };
  }

  if (
    !hasStatIntent &&
    /^(thanks?|thank\s+you|thx|ty|cheers|awesome|nice|cool|great|good\s+job|lit|super|love\s+it|amazing)\b/i.test(q)
  ) {
    return {
      answer: `Glad to help! Enjoy the action in ${context.teamA} vs ${context.teamB} (${sb.battingTeam} ${sb.runs}/${sb.wickets} after ${sb.overs} ov). Tap anything below to keep exploring.`,
      grounded: true,
      scope: 'match',
      source: 'instant',
      clarifyingOptions: [
        'Last over summary',
        'Best bowler in this match',
        ...(compact ? [`Season ${compact.currentSeason} Orange Cap`, 'List all past champions'] : ['Fall of wickets']),
      ],
    };
  }

  if (
    !hasStatIntent &&
    /^(bye+|goodbye|see\s+ya|cya|later|good\s+night|gn|take\s+care)\b/i.test(q)
  ) {
    return {
      answer: `See you back for the next big over! ${context.teamA} vs ${context.teamB} stands at ${sb.battingTeam} ${sb.runs}/${sb.wickets} (${sb.overs} ov).`,
      grounded: true,
      scope: 'match',
      source: 'instant',
    };
  }

  if (
    !hasStatIntent &&
    (/\b(help|what\s+can\s+(you|u)\s+do|what\s+do\s+(you|u)\s+do|how\s+to\s+use|commands|what\s+can\s+i\s+ask|who\s+(are|r)\s+(you|u)|what\s+(are|r)\s+(you|u)|are\s+(you|u)\s+(ai|a\s+bot)|features)\b/i.test(q) ||
      /^intro[!.,\s]*$/i.test(q))
  ) {
    return {
      answer: `I'm your live cricket stats companion for Krikbuzz Live. Ask me anything about ${context.teamA} vs ${context.teamB}${compact ? `, Season ${compact.currentSeason} leaders, points table, squads, or past champions` : ''}.`,
      grounded: true,
      scope: compact ? 'tournament' : 'match',
      source: 'instant',
      clarifyingOptions: [
        'Match status',
        'Top scorer in this match',
        ...(compact ? ['Points table', 'List all past champions'] : ['Best bowler in this match']),
      ],
      structured: {
        headline: 'What you can ask me',
        subtitle: 'Instant, grounded stats with zero guessing',
        sections: [
          {
            type: 'bullets',
            items: [
              'Live match: score, CRR/RRR, chase equation, crease, fall of wickets, last over',
              ...(compact
                ? [
                    `Season ${compact.currentSeason}: Orange Cap, Purple Cap, points table, team squads`,
                    `History: past champions, team titles, records, semi-finals, and final scores`,
                  ]
                : []),
            ],
          },
        ],
      },
    };
  }

  if (
    !hasStatIntent &&
    /\b(status|match\s+status|update|live\s+update|summary|recap|situation|what'?s\s+happening|whats\s+happening|wow|omg|crazy|close\s+match|thriller|exciting|what\s+a\s+match|let'?s\s+go|who\s+will\s+win|who\s+wins)\b/i.test(q)
  ) {
    const recentStrip = context.recentBalls.slice(-6).map((b) =>
      b.isWicket ? 'W' : b.extraType === 'wide' ? `${b.totalRuns}wd` : b.extraType === 'no-ball' ? `${b.totalRuns}nb` : String(b.totalRuns)
    );
    const isPredictionAsk = /\b(who\s+will\s+win|who\s+wins)\b/i.test(q);
    return {
      answer: isPredictionAsk
        ? `No crystal ball here, only live numbers! ${liveSnapshotLine}${recentStrip.length > 0 ? ` Last balls: ${recentStrip.join(' ')}.` : ''}`
        : `${stageShort} update: ${liveSnapshotLine}${recentStrip.length > 0 ? ` Recent balls: ${recentStrip.join(' ')}.` : ''}`,
      grounded: true,
      scope: 'match',
      source: 'instant',
      clarifyingOptions: liveQuickChips,
      structured: {
        headline: `${stageShort}: ${sb.battingTeam} ${sb.runs}/${sb.wickets} (${sb.overs})`,
        subtitle: isPredictionAsk ? liveSnapshotLine : undefined,
        body: isPredictionAsk
          ? 'No crystal ball here, only the live numbers right now.'
          : liveSnapshotLine,
        stats: [
          { label: 'CRR', value: sb.runRate.toFixed(2), accent: 'green' },
          ...(sb.runsNeeded !== null && sb.runsNeeded > 0 && sb.ballsRemaining !== null && context.status !== 'completed'
            ? [{ label: 'Need', value: `${sb.runsNeeded} off ${sb.ballsRemaining}`, accent: 'amber' as const }]
            : []),
          ...(sb.requiredRunRate !== null && context.status !== 'completed'
            ? [{ label: 'RRR', value: sb.requiredRunRate.toFixed(2), accent: 'red' as const }]
            : []),
          ...(recentStrip.length > 0
            ? [{ label: 'Last 6 Balls', value: recentStrip.join(' '), accent: 'blue' as const }]
            : []),
        ],
      },
    };
  }

  // 0b. Refuse external real-world cricket & unrelated topics honestly
  if (isExternalOutOfScope(q)) {
    return {
      answer: compact
        ? `I only have data for the live match (${context.teamA} vs ${context.teamB}) and the ${compact.name} archive. I do not have external real-world cricket history or outside information.`
        : 'The current match data does not contain that information. I can only answer questions about the live score, batting, bowling, overs, and wickets in this match.',
      grounded: true,
      scope: compact ? 'tournament' : 'match',
    };
  }

  const mentionsMatch = /\b(this match|current match|today'?s match|live match|now|in match)\b/.test(q);
  const mentionsCurrentSeason = /\b(this season|current season|overall|so far)\b/.test(q);
  const mentionsAllSeasons = /\b(all seasons|all tournaments|past champions|history|every season|most trophies|most titles|most wins|who won the most|which team won (the )?most|all winners|season winners|champions list|trophy count|trophies|all titles|who won which season|which team won which season|never won|no titles?|zero titles?)\b/.test(q);
  const mentionsDefendingChamp = /\b(defending champion|reigning champion|current champion|last champion|previous champion|latest champion|latest winner)\b/.test(q);

  // 1. All-time champions / trophy tally / teams with zero titles
  if (compact && mentionsAllSeasons) {
    if (compact.pastChampions.length === 0) {
      return {
        answer: `No past seasons have finished yet. ${compact.name} is currently in Season ${compact.currentSeason} (${compact.stage}).`,
        grounded: true,
        scope: 'tournament',
      };
    }

    if (/\b(never won|no titles?|zero titles?)\b/.test(q)) {
      const winless = ALL_TEAMS.filter((team) => (compact.trophyCounts[team] ?? 0) === 0);
      return {
        answer:
          winless.length === 0
            ? `Every team in ${compact.name} has won at least one title.`
            : `Teams that have not won a completed season yet: ${formatList(winless)}.`,
        grounded: true,
        scope: 'tournament',
      };
    }

    const list = compact.pastChampions
      .map((c) => `Season ${c.season}: ${c.champion} (beat ${c.runnerUp})`)
      .join(', ');
    const sortedCounts = Object.entries(compact.trophyCounts).sort((a, b) => b[1] - a[1]);
    let trophyLine = '';
    let trophyHeadline = `${compact.name} Champions`;
    if (sortedCounts.length > 0) {
      const maxTitles = sortedCounts[0][1];
      const leaders = sortedCounts.filter(([, count]) => count === maxTitles).map(([team]) => team);
      trophyLine =
        leaders.length === 1
          ? ` Most titles: ${leaders[0]} with ${maxTitles}.`
          : ` Most titles: ${formatList(leaders)} with ${maxTitles} each.`;
      trophyHeadline =
        leaders.length === 1
          ? `Most titles: ${leaders[0]} (${maxTitles})`
          : `Most titles: ${formatList(leaders)} (${maxTitles}\u00A0each)`;
    }
    return {
      answer: `Past champions: ${list}.${trophyLine}`,
      grounded: true,
      scope: 'tournament',
      source: 'instant',
      structured: {
        headline: trophyHeadline,
        subtitle: `${compact.pastChampions.length} completed ${compact.pastChampions.length === 1 ? 'season' : 'seasons'} archived`,
        stats: sortedCounts.map(([team, count], idx) => ({
          label: team,
          value: `${count} ${count === 1 ? 'title' : 'titles'}`,
          accent: idx === 0 || count === sortedCounts[0]?.[1] ? 'amber' : 'neutral',
        })),
        sections: [
          {
            type: 'table',
            title: 'Season Winners',
            columns: ['Season', 'Champion', 'Runner-up', 'Result'],
            rows: compact.pastChampions.map((c) => [`S${c.season}`, c.champion, c.runnerUp, c.summary]),
            initialRows: 8,
            highlightCol: 1,
          },
        ],
      },
    };
  }

  // 2. Defending / latest finished champion
  if (compact && mentionsDefendingChamp && requestedSeason === null) {
    const latest = compact.pastChampions[0];
    if (!latest) {
      return {
        answer: `No defending champion yet because Season ${compact.currentSeason} is the first season on record.`,
        grounded: true,
        scope: 'tournament',
        source: 'instant',
      };
    }
    return {
      answer: `Defending champion is ${latest.champion}, who won Season ${latest.season} by beating ${latest.runnerUp} (${latest.summary}).`,
      grounded: true,
      scope: 'tournament',
      source: 'instant',
      structured: {
        headline: `Defending Champion: ${latest.champion}`,
        subtitle: latest.summary,
        stats: [
          { label: 'Season', value: `Season ${latest.season}`, accent: 'blue' },
          { label: 'Champion', value: latest.champion, accent: 'green' },
          { label: 'Runner-up', value: latest.runnerUp, accent: 'neutral' },
        ],
      },
    };
  }

  // 3. Specific Season questions ("Who won Season 3?", "highest runs in season 1", "Did India win Season 7?")
  if (compact && requestedSeason !== null) {
    const wantsTopScorer = /\b(top\s*scorer|orange\s*cap|highest\s*scorer|leading\s*scorer|highest\s*runs?|most\s*runs?|max\s*runs?|top\s*runs?|leading\s*runs?|scored?\s+(the\s+)?(highest|most|max)|best\s*batt?er|best\s*batsm[ae]n|run\s*scorer|top\s*batt?er)\b/.test(q);
    const wantsTopWicket = /\b(top\s*wicket|purple\s*cap|highest\s*wickets?|most\s*wickets?|max\s*wickets?|best\s*bowler|top\s*bowler|leading\s*wicket|wicket[\s-]*taker|took\s+(the\s+)?(most|highest|max))\b/.test(q);
    const wantsRunnerUp = /\b(runner[\s-]?up|second\s*place|2nd\s*place|lost\s+(the\s+)?final|who\s*lost)\b/.test(q);
    const wantsWinner =
      /\b(won|win|winner|champion|title|trophy|beat|defeated)\b/.test(q) &&
      !/\bhow many matches\b/.test(q);
    const wantsSummary = /^\s*(hey\s+)?(tell\s+me\s+about\s+|show\s+)?(season\s*\d+|s\d+)(\s+(summary|overview|details|info|recap))?\s*\??\s*$/i.test(q);

    // For current season, handle top scorer / wickets / winner directly; otherwise fall through
    // to current-season standings, squads, fixtures & records instead of falsely saying "not in archive".
    if (requestedSeason === compact.currentSeason) {
      if (wantsTopScorer) {
        const oc = compact.currentSeasonLeaders.orangeCap;
        return {
          answer: oc
            ? `Season ${compact.currentSeason} Orange Cap leader is ${oc.name} (${oc.team}) with ${oc.runs} runs in ${oc.matches} ${oc.matches === 1 ? 'match' : 'matches'} (HS ${oc.hsLabel}, SR ${oc.strikeRate}).`
            : `No runs have been recorded yet in Season ${compact.currentSeason}.`,
          grounded: true,
          scope: 'season',
          source: 'instant',
        };
      }
      if (wantsTopWicket) {
        const pc = compact.currentSeasonLeaders.purpleCap;
        return {
          answer: pc
            ? `Season ${compact.currentSeason} Purple Cap leader is ${pc.name} (${pc.team}) with ${pc.wickets} ${pc.wickets === 1 ? 'wicket' : 'wickets'} in ${pc.matches} ${pc.matches === 1 ? 'match' : 'matches'} (best ${pc.bestLabel}).`
            : `No wickets have been recorded yet in Season ${compact.currentSeason}.`,
          grounded: true,
          scope: 'season',
          source: 'instant',
        };
      }
      if (wantsWinner || wantsRunnerUp) {
        return {
          answer: `Season ${compact.currentSeason} is still in progress (${compact.stage}). No champion has been crowned yet.`,
          grounded: true,
          scope: 'tournament',
          source: 'instant',
        };
      }
    }

    const past =
      requestedSeason === compact.currentSeason
        ? undefined
        : compact.pastChampions.find((c) => c.season === requestedSeason);
    if (requestedSeason !== compact.currentSeason && !past) {
      return {
        answer: `Season ${requestedSeason} is not in the saved tournament archive. Available finished seasons: ${
          compact.pastChampions.length > 0
            ? compact.pastChampions.map((c) => `Season ${c.season}`).join(', ')
            : 'none yet'
        }.`,
        grounded: true,
        scope: 'tournament',
        source: 'instant',
      };
    }

    if (past) {

    const archivedSeasonsList = compact.pastChampions
      .filter((c) => c.hasArchivedPlayerStats)
      .map((c) => c.season)
      .sort((a, b) => a - b);
    const fullArchiveList = compact.pastChampions
      .filter((c) => c.hasFullEventArchive)
      .map((c) => c.season)
      .sort((a, b) => a - b);
    const archiveHint =
      archivedSeasonsList.length > 0
        ? ` Player awards are archived starting from Season ${archivedSeasonsList[0]}${
            fullArchiveList.length > 0 ? ` (full match-by-match events and records from Season ${fullArchiveList[0]} onward)` : ''
          }.`
        : '';

    const wantsSemiFinals = /\b(semi[\s-]?finals?|sf1|sf2|semis|knockouts?)\b/.test(q);
    const wantsFinalScore = /\b(final score|scorecard|final result|final match|venue|where was|played at)\b/.test(q);
    const wantsStandings = /\b(standings|points table|qualified|qualify|table|group a|group b)\b/.test(q);
    const wantsMostSixes = /\b(most sixes|most 6s|highest sixes)\b/.test(q);
    const wantsMostFours = /\b(most fours|most 4s|highest fours)\b/.test(q);
    const wantsMostBoundaries = /\b(most boundaries|highest boundaries)\b/.test(q);
    const wantsHighestScore = /\b(highest score|highest individual|best score|biggest knock)\b/.test(q);
    const wantsBestEconomy = /\b(best economy|lowest economy|most economical)\b/.test(q);
    const wantsBestStrikeRate = /\b(best strike rate|highest strike rate|highest sr)\b/.test(q);
    const wantsBestFigures = /\b(best figures|best bowling|bowling figures)\b/.test(q);
    const wantsTeamTotal = /\b(highest total|highest team total|lowest total|lowest team total|team score)\b/.test(q);

    if (wantsSemiFinals) {
      if (past.semiFinals.length > 0) {
        const list = past.semiFinals
          .map((sf) => `${sf.stageLabel} (${sf.venue}): ${sf.teamA} ${sf.teamAScore} vs ${sf.teamB} ${sf.teamBScore} (${sf.summary})`)
          .join('; ');
        return {
          answer: `Season ${past.season} semi-finals: ${list}.`,
          grounded: true,
          scope: 'tournament',
          source: 'instant',
          structured: {
            headline: `Season ${past.season} Semi-Finals`,
            sections: [
              {
                type: 'list',
                items: past.semiFinals.map((sf) => ({
                  badge: sf.stageLabel.replace(/Semi-Final\s*/i, 'SF'),
                  primary: `${sf.teamA} ${sf.teamAScore} vs ${sf.teamB} ${sf.teamBScore}`,
                  secondary: sf.summary,
                })),
              },
            ],
          },
        };
      }
      return {
        answer: `Season ${past.season} was won by ${past.champion} (beat ${past.runnerUp}), but semi-final scorecards were not archived for that earlier season.${archiveHint}`,
        grounded: true,
        scope: 'tournament',
        source: 'instant',
      };
    }
    if (wantsFinalScore) {
      if (past.finalScorecard) {
        const fs = past.finalScorecard;
        return {
          answer: `Season ${past.season} Final at ${fs.venue}: ${fs.teamA} ${fs.teamAScore} vs ${fs.teamB} ${fs.teamBScore}. ${fs.summary}.`,
          grounded: true,
          scope: 'tournament',
          source: 'instant',
          structured: {
            headline: `Season ${past.season} Final`,
            subtitle: `${fs.venue} | ${fs.summary}`,
            stats: [
              { label: fs.teamA, value: fs.teamAScore, accent: fs.winner === fs.teamA ? 'green' : 'neutral' },
              { label: fs.teamB, value: fs.teamBScore, accent: fs.winner === fs.teamB ? 'green' : 'neutral' },
            ],
          },
        };
      }
      return {
        answer: `Season ${past.season} Final: ${past.champion} beat ${past.runnerUp} (${past.summary}). Detailed scorecard and venue were not archived for that earlier season.${archiveHint}`,
        grounded: true,
        scope: 'tournament',
        source: 'instant',
      };
    }
    if (wantsStandings) {
      if (past.finalStandings) {
        const fmt = (rows: ArchivedStandingRow[]) =>
          rows.map((r) => `${r.team} (${r.points} pts, NRR ${r.nrr >= 0 ? '+' : ''}${r.nrr}${r.qualified ? ', Q' : ''})`).join(', ');
        const toArchivedTable = (title: string, rows: ArchivedStandingRow[]): AskStructuredSection => ({
          type: 'table',
          title,
          columns: ['Team', 'P', 'W', 'L', 'Pts', 'NRR'],
          rows: rows.map((r) => [
            r.qualified ? `${r.team} (Q)` : r.team,
            String(r.played),
            String(r.won),
            String(r.lost),
            String(r.points),
            `${r.nrr >= 0 ? '+' : ''}${r.nrr}`,
          ]),
          highlightCol: 4,
        });
        return {
          answer: `Season ${past.season} final standings. Group A: ${fmt(past.finalStandings.groupA)}. Group B: ${fmt(past.finalStandings.groupB)}.`,
          grounded: true,
          scope: 'tournament',
          source: 'instant',
          structured: {
            headline: `Season ${past.season} Final Standings`,
            sections: [
              toArchivedTable('Group A', past.finalStandings.groupA),
              toArchivedTable('Group B', past.finalStandings.groupB),
            ],
          },
        };
      }
      return {
        answer: `Season ${past.season} was won by ${past.champion} (beat ${past.runnerUp}), but final group standings were not archived for that earlier season.${archiveHint}`,
        grounded: true,
        scope: 'tournament',
        source: 'instant',
      };
    }
    if (wantsMostSixes && past.records?.mostSixes) {
      const r = past.records.mostSixes;
      return { answer: `In Season ${past.season}, ${r.name} (${r.team}) hit the most sixes with ${r.sixes} (${r.runs} total runs).`, grounded: true, scope: 'tournament' };
    }
    if (wantsMostFours && past.records?.mostFours) {
      const r = past.records.mostFours;
      return { answer: `In Season ${past.season}, ${r.name} (${r.team}) hit the most fours with ${r.fours} (${r.runs} total runs).`, grounded: true, scope: 'tournament' };
    }
    if (wantsMostBoundaries && past.records?.mostBoundaries) {
      const r = past.records.mostBoundaries;
      return { answer: `In Season ${past.season}, ${r.name} (${r.team}) hit the most boundaries with ${r.boundaries} (${r.fours} fours, ${r.sixes} sixes).`, grounded: true, scope: 'tournament' };
    }
    if (wantsHighestScore && past.records?.highestScore) {
      const r = past.records.highestScore;
      return { answer: `In Season ${past.season}, ${r.name} (${r.team}) had the highest individual score: ${r.hsLabel}.`, grounded: true, scope: 'tournament' };
    }
    if (wantsBestEconomy && past.records?.bestEconomy) {
      const r = past.records.bestEconomy;
      return { answer: `In Season ${past.season}, ${r.name} (${r.team}) had the best economy at ${r.economy.toFixed(2)} (${r.wickets} wickets).`, grounded: true, scope: 'tournament' };
    }
    if (wantsBestStrikeRate && past.records?.bestStrikeRate) {
      const r = past.records.bestStrikeRate;
      return { answer: `In Season ${past.season}, ${r.name} (${r.team}) had the best strike rate at ${r.strikeRate.toFixed(1)} (${r.runs} runs).`, grounded: true, scope: 'tournament' };
    }
    if (wantsBestFigures && past.records?.bestFigures) {
      const r = past.records.bestFigures;
      return { answer: `In Season ${past.season}, ${r.name} (${r.team}) recorded the best bowling figures: ${r.bestLabel}.`, grounded: true, scope: 'tournament' };
    }
    if (wantsTeamTotal && past.records) {
      const isLowest = /\blowest\b/.test(q);
      const t = isLowest ? past.records.lowestTeamTotal : past.records.highestTeamTotal;
      if (t) {
        return {
          answer: `${isLowest ? 'Lowest' : 'Highest'} team total in Season ${past.season}: ${t.team} ${t.runs}/${t.wickets} (${t.overs} ov) vs ${t.opponent} in ${t.stageLabel}.`,
          grounded: true,
          scope: 'tournament',
        };
      }
    }

    if (wantsTopScorer) {
      return {
        answer: past.orangeCap
          ? `In Season ${past.season}, ${past.orangeCap.name} (${past.orangeCap.team}) was the top scorer with ${past.orangeCap.runs} runs (HS ${past.orangeCap.hsLabel}).`
          : `Season ${past.season} was won by ${past.champion} (beat ${past.runnerUp}), but player-level top scorer stats were not archived for that earlier season.${archiveHint}`,
        grounded: true,
        scope: 'tournament',
      };
    }
    if (wantsTopWicket) {
      return {
        answer: past.purpleCap
          ? `In Season ${past.season}, ${past.purpleCap.name} (${past.purpleCap.team}) led wickets with ${past.purpleCap.wickets} ${past.purpleCap.wickets === 1 ? 'wicket' : 'wickets'} (best ${past.purpleCap.bestLabel}).`
          : `Season ${past.season} was won by ${past.champion} (beat ${past.runnerUp}), but player-level bowling stats were not archived for that earlier season.${archiveHint}`,
        grounded: true,
        scope: 'tournament',
      };
    }
    if (wantsRunnerUp) {
      return {
        answer: `${past.runnerUp} finished runner-up in Season ${past.season}, losing the Final to ${past.champion} (${past.summary}).`,
        grounded: true,
        scope: 'tournament',
      };
    }
    if (mentionedTeams.length === 1 && /\b(did|was|were|has|have)\b/.test(q) && wantsWinner) {
      const team = mentionedTeams[0];
      if (past.champion === team) {
        return {
          answer: `Yes, ${team} won Season ${past.season}, beating ${past.runnerUp} (${past.summary}).`,
          grounded: true,
          scope: 'tournament',
        };
      }
      return {
        answer: `No, ${team} did not win Season ${past.season}. ${past.champion} won by beating ${past.runnerUp} (${past.summary}).`,
        grounded: true,
        scope: 'tournament',
      };
    }
    if (wantsWinner || wantsSummary) {
      return {
        answer: `Season ${past.season} was won by ${past.champion}, who beat ${past.runnerUp} (${past.summary}).${
          past.orangeCap ? ` Orange Cap: ${past.orangeCap.name} (${past.orangeCap.runs} runs).` : ''
        }${
          past.purpleCap ? ` Purple Cap: ${past.purpleCap.name} (${past.purpleCap.wickets} wkts).` : ''
        }`,
        grounded: true,
        scope: 'tournament',
        source: 'instant',
        structured: {
          headline: `Season ${past.season} Champion: ${past.champion}`,
          subtitle: past.summary,
          stats: [
            { label: 'Champion', value: past.champion, accent: 'green' },
            { label: 'Runner-up', value: past.runnerUp, accent: 'neutral' },
            ...(past.orangeCap
              ? [{ label: 'Orange Cap', value: `${past.orangeCap.name} (${past.orangeCap.runs})`, accent: 'amber' as const }]
              : []),
            ...(past.purpleCap
              ? [{ label: 'Purple Cap', value: `${past.purpleCap.name} (${past.purpleCap.wickets}w)`, accent: 'red' as const }]
              : []),
          ],
        },
      };
    }

    // All match results / schedule recap for a specific past season
    if (/\b(all\s+match|matches|results?|fixtures?|schedule|games?)\b/.test(q) && past.matchResults && past.matchResults.length > 0) {
      const relevant =
        mentionedTeams.length > 0
          ? past.matchResults.filter((m) => mentionedTeams.includes(m.teamA) || mentionedTeams.includes(m.teamB))
          : past.matchResults;
      if (relevant.length > 0) {
        const list = relevant
          .map((m) => `${m.stageLabel}: ${m.teamA} ${m.teamAScore} vs ${m.teamB} ${m.teamBScore} (${m.summary})`)
          .join('; ');
        return {
          answer: `Season ${past.season} results: ${list}.`,
          grounded: true,
          scope: 'tournament',
          source: 'instant',
          structured: {
            headline: `Season ${past.season} Match Results`,
            sections: [
              {
                type: 'list',
                items: relevant.map((m) => ({
                  badge: m.stageLabel.replace(/Group\s+([AB])\s+Match\s+/i, '$1').replace(/Semi-Final\s*/i, 'SF'),
                  primary: `${m.teamA} ${m.teamAScore} vs ${m.teamB} ${m.teamBScore}`,
                  secondary: m.summary,
                })),
              },
            ],
          },
        };
      }
    }

    // Specific player lookup inside an archived season's top 5 batters/bowlers
    const matchedBatter = (past.topBatters ?? []).find((b) => {
      const last = b.name.split(' ').pop()?.toLowerCase() ?? '';
      return q.includes(b.name.toLowerCase()) || (last.length >= 4 && q.includes(last));
    });
    const matchedBowler = (past.topBowlers ?? []).find((b) => {
      const last = b.name.split(' ').pop()?.toLowerCase() ?? '';
      return q.includes(b.name.toLowerCase()) || (last.length >= 4 && q.includes(last));
    });
    if (matchedBatter || matchedBowler) {
      const parts: string[] = [];
      if (matchedBatter) {
        parts.push(`${matchedBatter.name} (${matchedBatter.team}) scored ${matchedBatter.runs} runs (SR ${matchedBatter.strikeRate}) in Season ${past.season}`);
      }
      if (matchedBowler) {
        parts.push(`${matchedBowler.name} (${matchedBowler.team}) took ${matchedBowler.wickets} ${matchedBowler.wickets === 1 ? 'wicket' : 'wickets'}${matchedBowler.economy !== null ? ` (econ ${matchedBowler.economy})` : ''} in Season ${past.season}`);
      }
      return {
        answer: `${parts.join('. ')}.`,
        grounded: true,
        scope: 'tournament',
      };
    }

    // Never silently answer "who won" when the user asked something else about that season!
    return {
      answer: `I could not pinpoint that exact Season ${past.season} detail. Try asking about the champion, Orange Cap, Purple Cap, semi-finals, final score, standings, or records.`,
      grounded: true,
      scope: 'clarify',
      clarifyingOptions: [
        `Who won Season ${past.season}?`,
        `Orange Cap in Season ${past.season}`,
        `Purple Cap in Season ${past.season}`,
        `Final score of Season ${past.season}`,
      ],
    };
    }
  }

  // 4. Team-filtered tournament history without a season number ("which season india won", "how many titles new zealand won", "who beat pakistan in the final")
  if (compact && mentionedTeams.length > 0 && !mentionsMatch) {
    const mentionsHistoryIntent = /\b(seasons?|won|win|winner|champion|champions|titles?|troph(?:y|ies)|finals?|runner[\s-]?up|beat|defeated|lost|times|how many|when|ever)\b/.test(q);
    if (mentionsHistoryIntent) {
      // Two teams asked about finals or trophy comparison together
      if (mentionedTeams.length >= 2 && /\b(compare|comparison|more|most|better|vs|versus|final|finals|beat|defeated|won|champion|season|seasons|title|titles|troph(?:y|ies))\b/.test(q)) {
        const [t1, t2] = mentionedTeams;
        if (/\b(compare|comparison|more|most|better|titles?|troph(?:y|ies))\b/.test(q) && !/\bfinal\b/.test(q)) {
          const w1 = compact.pastChampions.filter((c) => c.champion === t1).sort((a, b) => a.season - b.season);
          const w2 = compact.pastChampions.filter((c) => c.champion === t2).sort((a, b) => a.season - b.season);
          const fmtTeam = (tm: TeamName, wins: typeof w1) =>
            wins.length === 0
              ? `${tm} has 0 titles`
              : `${tm} has ${wins.length} ${wins.length === 1 ? 'title' : 'titles'} (${wins.map((w) => `Season ${w.season}`).join(', ')})`;
          const edge =
            w1.length === w2.length
              ? `They are tied on ${w1.length} each.`
              : `${w1.length > w2.length ? t1 : t2} leads by ${Math.abs(w1.length - w2.length)}.`;
          return {
            answer: `${fmtTeam(t1, w1)}, while ${fmtTeam(t2, w2)}. ${edge}`,
            grounded: true,
            scope: 'tournament',
          };
        }
        const clashes = compact.pastChampions
          .filter(
            (c) =>
              (c.champion === t1 && c.runnerUp === t2) ||
              (c.champion === t2 && c.runnerUp === t1)
          )
          .sort((a, b) => a.season - b.season);
        if (clashes.length === 0) {
          return {
            answer: `${t1} and ${t2} have not faced each other in a completed ${compact.name} Final yet.`,
            grounded: true,
            scope: 'tournament',
          };
        }
        return {
          answer: `Finals between ${t1} and ${t2}: ${formatList(
            clashes.map((c) => `Season ${c.season} (${c.champion} beat ${c.runnerUp})`)
          )}.`,
          grounded: true,
          scope: 'tournament',
        };
      }

      const team = mentionedTeams[0];
      const asksWhoBeatTeam =
        /\b(who\s+beat|who\s+defeated|lost\s+to|los[et]\s+(the\s+)?final|defeated\s+by|runner[\s-]?up|second\s+place|2nd\s+place)\b/.test(q);
      const asksWhoTeamBeat = /\bwho\s+did\s+.+\s+beat\b/.test(q);

      if (asksWhoBeatTeam && !asksWhoTeamBeat) {
        const losses = compact.pastChampions
          .filter((c) => c.runnerUp === team)
          .sort((a, b) => a.season - b.season);
        if (losses.length === 0) {
          return {
            answer: `${team} has not lost a completed ${compact.name} Final yet.`,
            grounded: true,
            scope: 'tournament',
          };
        }
        return {
          answer: `${team} finished runner-up in ${losses.length} ${losses.length === 1 ? 'season' : 'seasons'}: ${formatList(
            losses.map((l) => `Season ${l.season} (lost to ${l.champion})`)
          )}.`,
          grounded: true,
          scope: 'tournament',
        };
      }

      if (/\b(finals?|appearance|appearances)\b/.test(q) && !/\b(won|win|title|champion|trophy)\b/.test(q)) {
        const appearances = compact.pastChampions
          .filter((c) => c.champion === team || c.runnerUp === team)
          .sort((a, b) => a.season - b.season);
        if (appearances.length === 0) {
          return {
            answer: `${team} has not played in a completed ${compact.name} Final yet.`,
            grounded: true,
            scope: 'tournament',
          };
        }
        return {
          answer: `${team} has appeared in ${appearances.length} ${appearances.length === 1 ? 'Final' : 'Finals'}: ${formatList(
            appearances.map((a) =>
              a.champion === team
                ? `Season ${a.season} (won vs ${a.runnerUp})`
                : `Season ${a.season} (runner-up vs ${a.champion})`
            )
          )}.`,
          grounded: true,
          scope: 'tournament',
        };
      }

      return {
        answer: formatTeamTitles(team, compact.pastChampions, compact.name),
        grounded: true,
        scope: 'tournament',
        source: 'instant',
        structured: (() => {
          const wins = compact.pastChampions
            .filter((c) => c.champion === team)
            .sort((a, b) => b.season - a.season);
          const runnerUps = compact.pastChampions
            .filter((c) => c.runnerUp === team)
            .sort((a, b) => b.season - a.season);
          const combined = [
            ...wins.map((w) => ({ season: w.season, result: 'Won', opponent: w.runnerUp })),
            ...runnerUps.map((r) => ({ season: r.season, result: 'Runner-up', opponent: r.champion })),
          ].sort((a, b) => b.season - a.season);
          return {
            headline:
              wins.length === 0
                ? `${team}: 0 titles so far`
                : `${team}: ${wins.length} ${wins.length === 1 ? 'title' : 'titles'}`,
            subtitle: `Across ${compact.pastChampions.length} completed seasons`,
            stats: [
              { label: 'Titles Won', value: String(wins.length), accent: wins.length > 0 ? 'green' : 'neutral' },
              { label: 'Runner-up', value: String(runnerUps.length), accent: runnerUps.length > 0 ? 'amber' : 'neutral' },
              { label: 'Finals', value: String(combined.length), accent: 'blue' },
            ],
            sections:
              combined.length > 0
                ? [
                    {
                      type: 'table',
                      title: `${team} Final Appearances`,
                      columns: ['Season', 'Result', 'Opponent'],
                      rows: combined.map((row) => [`S${row.season}`, row.result, row.opponent]),
                      initialRows: 8,
                      highlightCol: 1,
                    },
                  ]
                : undefined,
          };
        })(),
      };
    }
  }

  // 5. Explicit current-season Orange/Purple Cap questions
  if (compact && /\b(orange cap|purple cap)\b/.test(q)) {
    if (q.includes('orange cap')) {
      const oc = compact.currentSeasonLeaders.orangeCap;
      return {
        answer: oc
          ? `${oc.name} (${oc.team}) currently holds the Season ${compact.currentSeason} Orange Cap with ${oc.runs} runs across ${oc.matches} ${oc.matches === 1 ? 'match' : 'matches'} (HS ${oc.hsLabel}).`
          : `No Orange Cap leader yet in Season ${compact.currentSeason}.`,
        grounded: true,
        scope: 'season',
        source: 'instant',
        structured: oc
          ? {
              headline: `${oc.name} (${oc.team})`,
              subtitle: `Season ${compact.currentSeason} Orange Cap Leader`,
              stats: [
                { label: 'Runs', value: String(oc.runs), accent: 'amber' },
                { label: 'Matches', value: String(oc.matches), accent: 'neutral' },
                { label: 'High Score', value: oc.hsLabel, accent: 'green' },
                { label: 'Strike Rate', value: String(oc.strikeRate), accent: 'blue' },
              ],
            }
          : undefined,
      };
    }
    const pc = compact.currentSeasonLeaders.purpleCap;
    return {
      answer: pc
        ? `${pc.name} (${pc.team}) currently holds the Season ${compact.currentSeason} Purple Cap with ${pc.wickets} ${pc.wickets === 1 ? 'wicket' : 'wickets'} across ${pc.matches} ${pc.matches === 1 ? 'match' : 'matches'} (best ${pc.bestLabel}).`
        : `No Purple Cap leader yet in Season ${compact.currentSeason}.`,
      grounded: true,
      scope: 'season',
      source: 'instant',
      structured: pc
        ? {
            headline: `${pc.name} (${pc.team})`,
            subtitle: `Season ${compact.currentSeason} Purple Cap Leader`,
            stats: [
              { label: 'Wickets', value: String(pc.wickets), accent: 'red' },
              { label: 'Matches', value: String(pc.matches), accent: 'neutral' },
              { label: 'Best Bowling', value: pc.bestLabel, accent: 'green' },
              {
                label: 'Economy',
                value: pc.economy !== null ? pc.economy.toFixed(2) : '-',
                accent: 'blue',
              },
            ],
          }
        : undefined,
    };
  }

  // 6. Standings / qualification / team table position questions
  const asksTeamStanding =
    compact &&
    mentionedTeams.length > 0 &&
    !mentionsMatch &&
    /\b(points|pts|nrr|net run rate|standing|standings|position|rank|table|group|qualify|qualified)\b/.test(q);
  if (asksTeamStanding && compact) {
    const team = mentionedTeams[0];
    const inA = compact.groupAStandings.find((r) => r.team === team);
    const inB = compact.groupBStandings.find((r) => r.team === team);
    const row = inA ?? inB;
    const groupLabel = inA ? 'Group A' : 'Group B';
    if (row) {
      return {
        answer: `${team} in Season ${compact.currentSeason} ${groupLabel}: ${row.played} played, ${row.won} won, ${row.lost} lost, ${row.points} points, NRR ${row.nrr >= 0 ? '+' : ''}${row.nrr}${row.qualified ? ' (Qualified)' : ''}.`,
        grounded: true,
        scope: 'tournament',
        source: 'instant',
        structured: {
          headline: `${team} (${groupLabel})`,
          subtitle: `Season ${compact.currentSeason} Standing${row.qualified ? ' (Qualified)' : ''}`,
          stats: [
            { label: 'Played', value: String(row.played), accent: 'neutral' },
            { label: 'Won / Lost', value: `${row.won} / ${row.lost}`, accent: 'green' },
            { label: 'Points', value: String(row.points), accent: 'blue' },
            { label: 'NRR', value: `${row.nrr >= 0 ? '+' : ''}${row.nrr}`, accent: row.nrr >= 0 ? 'green' : 'red' },
          ],
        },
      };
    }
  }

  if (compact && /\b(points table|standings|qualify|qualified|top of group|group a|group b)\b/.test(q)) {
    const fmt = (rows: CompactTournamentContext['groupAStandings']) =>
      rows.map((r) => `${r.team} (${r.points} pts, NRR ${r.nrr >= 0 ? '+' : ''}${r.nrr}${r.qualified ? ', Q' : ''})`).join(', ');
    const toTable = (title: string, rows: CompactTournamentContext['groupAStandings']): AskStructuredSection => ({
      type: 'table',
      title,
      columns: ['Team', 'P', 'W', 'L', 'Pts', 'NRR'],
      rows: rows.map((r) => [
        r.qualified ? `${r.team} (Q)` : r.team,
        String(r.played),
        String(r.won),
        String(r.lost),
        String(r.points),
        `${r.nrr >= 0 ? '+' : ''}${r.nrr}`,
      ]),
      highlightCol: 4,
    });
    if (q.includes('group b')) {
      return {
        answer: `Season ${compact.currentSeason} Group B: ${fmt(compact.groupBStandings)}.`,
        grounded: true,
        scope: 'tournament',
        source: 'instant',
        structured: {
          headline: `Season ${compact.currentSeason} Group B`,
          sections: [toTable('Group B Standings', compact.groupBStandings)],
        },
      };
    }
    if (q.includes('group a')) {
      return {
        answer: `Season ${compact.currentSeason} Group A: ${fmt(compact.groupAStandings)}.`,
        grounded: true,
        scope: 'tournament',
        source: 'instant',
        structured: {
          headline: `Season ${compact.currentSeason} Group A`,
          sections: [toTable('Group A Standings', compact.groupAStandings)],
        },
      };
    }
    return {
      answer: `Season ${compact.currentSeason} standings. Group A: ${fmt(compact.groupAStandings)}. Group B: ${fmt(compact.groupBStandings)}.`,
      grounded: true,
      scope: 'tournament',
      source: 'instant',
      structured: {
        headline: `Season ${compact.currentSeason} Points Table`,
        subtitle: `Stage: ${compact.stage}`,
        sections: [
          toTable('Group A', compact.groupAStandings),
          toTable('Group B', compact.groupBStandings),
        ],
      },
    };
  }

  // 7. Current season metadata, team squads, captains, keepers & individual records
  if (compact && mentionedTeams.length > 0 && /\b(captain|skipper|lead|wicket\s*keeper|keeper|wk|squad|playing\s*11|playing\s*xi|players|roster)\b/.test(q)) {
    const team = mentionedTeams[0];
    const sq = compact.squads[team];
    if (sq) {
      if (/\b(captain|skipper|lead)\b/.test(q)) {
        return {
          answer: sq.captain
            ? `${sq.captain} is the captain of ${team}.`
            : `No captain is marked for ${team}.`,
          grounded: true,
          scope: 'tournament',
          source: 'instant',
        };
      }
      if (/\b(wicket\s*keeper|keeper|wk)\b/.test(q)) {
        return {
          answer: sq.wicketKeeper
            ? `${sq.wicketKeeper} is the wicketkeeper for ${team}.`
            : `No dedicated wicketkeeper is flagged in ${team}'s listed squad.`,
          grounded: true,
          scope: 'tournament',
          source: 'instant',
        };
      }
      return {
        answer: `${team} Playing 11: ${sq.players.join(', ')}${sq.captain ? ` (Captain: ${sq.captain})` : ''}.`,
        grounded: true,
        scope: 'tournament',
        source: 'instant',
        structured: {
          headline: `${team} Playing 11`,
          stats: [
            ...(sq.captain ? [{ label: 'Captain', value: sq.captain, accent: 'green' as const }] : []),
            ...(sq.wicketKeeper ? [{ label: 'Wicketkeeper', value: sq.wicketKeeper, accent: 'blue' as const }] : []),
          ],
          sections: [
            {
              type: 'list',
              title: 'Squad',
              items: sq.players.map((player, idx) => ({
                badge: String(idx + 1).padStart(2, '0'),
                primary: player,
                secondary:
                  player === sq.captain
                    ? 'Captain'
                    : player === sq.wicketKeeper
                    ? 'Wicketkeeper'
                    : undefined,
              })),
            },
          ],
        },
      };
    }
  }

  if (compact && !mentionsMatch && requestedSeason === null) {
    if (/\b(most sixes|most 6s|highest sixes|leading six)\b/.test(q)) {
      const top = [...compact.currentSeasonLeaders.topBatters].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)[0];
      return {
        answer: top && top.sixes > 0
          ? `${top.name} (${top.team}) has hit the most sixes in Season ${compact.currentSeason} with ${top.sixes} ${top.sixes === 1 ? 'six' : 'sixes'}.`
          : `No sixes have been hit yet in Season ${compact.currentSeason}.`,
        grounded: true,
        scope: 'season',
      };
    }
    if (/\b(most fours|most 4s|highest fours|leading four)\b/.test(q)) {
      const top = [...compact.currentSeasonLeaders.topBatters].sort((a, b) => b.fours - a.fours || b.runs - a.runs)[0];
      return {
        answer: top && top.fours > 0
          ? `${top.name} (${top.team}) has hit the most fours in Season ${compact.currentSeason} with ${top.fours} ${top.fours === 1 ? 'four' : 'fours'}.`
          : `No fours have been hit yet in Season ${compact.currentSeason}.`,
        grounded: true,
        scope: 'season',
      };
    }
    if (/\b(most boundaries|highest boundaries)\b/.test(q)) {
      const top = [...compact.currentSeasonLeaders.topBatters].sort((a, b) => (b.fours + b.sixes) - (a.fours + a.sixes) || b.runs - a.runs)[0];
      return {
        answer: top && top.fours + top.sixes > 0
          ? `${top.name} (${top.team}) leads Season ${compact.currentSeason} boundaries with ${top.fours + top.sixes} (${top.fours} fours, ${top.sixes} sixes).`
          : `No boundaries have been hit yet in Season ${compact.currentSeason}.`,
        grounded: true,
        scope: 'season',
      };
    }
    if (/\b(best economy|lowest economy|most economical)\b/.test(q)) {
      const leaders = computeTournamentLeaders({
        tournament: tournament!,
        liveBalls,
        liveTeamA: context.teamA,
        liveTeamB: context.teamB,
        scope: 'season',
      });
      const top = [...leaders.bowlers]
        .filter((b) => b.legalBalls >= 6 && b.economy !== null)
        .sort((a, b) => (a.economy ?? 99) - (b.economy ?? 99) || b.wickets - a.wickets)[0];
      return {
        answer: top
          ? `${top.name} (${top.team}) has the best economy in Season ${compact.currentSeason} at ${top.economy?.toFixed(2)} (${top.overs} ov, ${top.wickets} ${top.wickets === 1 ? 'wicket' : 'wickets'}, min 1 ov).`
          : `No bowler has bowled at least 1 over yet in Season ${compact.currentSeason}.`,
        grounded: true,
        scope: 'season',
      };
    }
    if (/\b(best strike rate|highest strike rate|highest sr)\b/.test(q)) {
      const leaders = computeTournamentLeaders({
        tournament: tournament!,
        liveBalls,
        liveTeamA: context.teamA,
        liveTeamB: context.teamB,
        scope: 'season',
      });
      const top = [...leaders.batters]
        .filter((b) => b.ballsFaced >= 4)
        .sort((a, b) => b.strikeRate - a.strikeRate || b.runs - a.runs)[0];
      return {
        answer: top
          ? `${top.name} (${top.team}) has the best strike rate in Season ${compact.currentSeason} at ${top.strikeRate.toFixed(1)} (${top.runs} off ${top.ballsFaced}b, min 4b).`
          : `No batter has faced at least 4 balls yet in Season ${compact.currentSeason}.`,
        grounded: true,
        scope: 'season',
      };
    }
    if (/\b(highest score|highest individual|best score|biggest knock)\b/.test(q)) {
      const leaders = computeTournamentLeaders({
        tournament: tournament!,
        liveBalls,
        liveTeamA: context.teamA,
        liveTeamB: context.teamB,
        scope: 'season',
      });
      const top = leaders.highestScore;
      return {
        answer: top
          ? `${top.name} (${top.team}) holds the highest individual score in Season ${compact.currentSeason}: ${top.hsLabel}.`
          : `No batting scores recorded yet in Season ${compact.currentSeason}.`,
        grounded: true,
        scope: 'season',
      };
    }
  }

  if (compact && /\b(what season|which season is (this|now|running)|current season\??|how many seasons)\b/.test(q)) {
    return {
      answer: `${compact.name} is currently in Season ${compact.currentSeason} (${compact.stage} stage), with ${compact.pastChampions.length} completed ${compact.pastChampions.length === 1 ? 'season' : 'seasons'} saved in the archive.`,
      grounded: true,
      scope: 'tournament',
    };
  }

  if (compact && (mentionsCurrentSeason || /\btournament\b/.test(q))) {
    if (/\b(top\s*scorer|highest\s*scorer|leading\s*scorer|highest\s*runs?|most\s*runs?|max\s*runs?|scored?\s+(the\s+)?(highest|most|max)|leading\s*runs?)\b/.test(q)) {
      const oc = compact.currentSeasonLeaders.orangeCap;
      return {
        answer: oc
          ? `Season ${compact.currentSeason} top scorer is ${oc.name} (${oc.team}) with ${oc.runs} runs in ${oc.matches} ${oc.matches === 1 ? 'match' : 'matches'} (HS ${oc.hsLabel}).`
          : `No runs recorded yet in Season ${compact.currentSeason}.`,
        grounded: true,
        scope: 'season',
      };
    }
    if (/\b(best\s*bowler|top\s*wicket|highest\s*wickets?|most\s*wickets?|leading\s*wicket|wicket[\s-]*taker)\b/.test(q)) {
      const pc = compact.currentSeasonLeaders.purpleCap;
      return {
        answer: pc
          ? `Season ${compact.currentSeason} top wicket-taker is ${pc.name} (${pc.team}) with ${pc.wickets} ${pc.wickets === 1 ? 'wicket' : 'wickets'} (best ${pc.bestLabel}).`
          : `No wickets recorded yet in Season ${compact.currentSeason}.`,
        grounded: true,
        scope: 'season',
      };
    }
  }

  // 8. Ambiguity detection: ask clarifying questions with clickable options
  if (hasTournament && compact && !mentionsMatch && !mentionsCurrentSeason && requestedSeason === null) {
    const isTopScorerAmbiguous = /^(who is |who's |show |tell me )?(the )?(top scorer|highest scorer|most runs)\??$/i.test(q);
    if (isTopScorerAmbiguous) {
      const options = [
        'Top scorer in this match',
        `Top scorer in Season ${compact.currentSeason}`,
        compact.pastChampions.length > 0
          ? `Top scorer in Season ${compact.pastChampions[0].season}`
          : 'Past champions',
      ];
      return {
        answer: `Do you mean the top scorer in the live match (${context.teamA} vs ${context.teamB}), across Season ${compact.currentSeason}, or from a past season?`,
        grounded: true,
        scope: 'clarify',
        clarifyingOptions: options,
      };
    }

    const isBestBowlerAmbiguous = /^(who is |who's |show |tell me )?(the )?(best bowler|top bowler|most wickets)\??$/i.test(q);
    if (isBestBowlerAmbiguous) {
      return {
        answer: `Do you want the leading bowler for this match (${context.teamA} vs ${context.teamB}) or across all of Season ${compact.currentSeason}?`,
        grounded: true,
        scope: 'clarify',
        clarifyingOptions: [
          'Best bowler in this match',
          `Purple Cap in Season ${compact.currentSeason}`,
          'Best economy in this match',
        ],
      };
    }

    const isWhoWonAmbiguous = /^(who won|winner|who is the champion|champion|which season)\??$/i.test(q);
    if (isWhoWonAmbiguous) {
      return {
        answer: `Are you asking about the live match (${context.teamA} vs ${context.teamB}), a specific season, or all past tournament champions?`,
        grounded: true,
        scope: 'clarify',
        clarifyingOptions: [
          'Status of this match',
          'List all past champions',
          ...(compact.pastChampions.length > 0
            ? [`Who won Season ${compact.pastChampions[0].season}?`]
            : []),
        ],
      };
    }
  }

  // 9. Fall back to live single-match deterministic Q&A with structured KPI cards/lists
  const matchAnswer = answerMatchQuestionDeterministically(question, context);
  const isGenericFallback = matchAnswer.includes('does not contain a specific answer');
  if (compact && isGenericFallback && /\b(season|seasons|tournament|cup|trophy|title|champion|final|won|winner|points|table|cap|runner)\b/.test(q)) {
    return {
      answer: `I could not pinpoint that exact tournament question. Try asking which season a team won, who holds the Orange or Purple Cap, or pick one below.`,
      grounded: true,
      scope: 'clarify',
      source: 'instant',
      clarifyingOptions: [
        'List all past champions',
        `Season ${compact.currentSeason} Orange Cap`,
        'Points table',
      ],
    };
  }

  let matchStructured: AskStructuredContent | undefined;
  if (!isGenericFallback) {
    const { scoreboard, battingStats, bowlingStats, fallOfWickets, overByOverRuns } = context;
    if (q.includes('top scorer') || q.includes('highest score') || q.includes('most runs') || q.includes('leading batter')) {
      const top = [...battingStats].sort((a, b) => b.runs - a.runs || a.ballsFaced - b.ballsFaced)[0];
      if (top) {
        matchStructured = {
          headline: `${top.name} (Top Scorer)`,
          subtitle: `${context.teamA} vs ${context.teamB}`,
          stats: [
            { label: 'Runs', value: `${top.runs} (${top.ballsFaced})`, accent: 'green' },
            { label: 'Strike Rate', value: String(top.strikeRate), accent: 'blue' },
            { label: '4s / 6s', value: `${top.fours} / ${top.sixes}`, accent: 'amber' },
          ],
        };
      }
    } else if (q.includes('best bowler') || q.includes('most wickets') || q.includes('leading bowler') || q.includes('top bowler')) {
      const best = [...bowlingStats].sort(
        (a, b) => b.wickets - a.wickets || a.economy - b.economy || a.runsConceded - b.runsConceded
      )[0];
      if (best && best.legalBalls > 0) {
        matchStructured = {
          headline: `${best.name} (Best Bowler)`,
          subtitle: `${context.teamA} vs ${context.teamB}`,
          stats: [
            { label: 'Figures', value: `${best.wickets}/${best.runsConceded}`, accent: 'red' },
            { label: 'Overs', value: best.overs, accent: 'neutral' },
            { label: 'Economy', value: String(best.economy), accent: 'blue' },
          ],
        };
      }
    } else if (q.includes('run rate') || q.includes('crr') || q.includes('rrr') || q.includes('required') || q.includes('score') || q.includes('total') || q.includes('target')) {
      matchStructured = {
        headline: `${scoreboard.battingTeam} ${scoreboard.runs}/${scoreboard.wickets} (${scoreboard.overs})`,
        subtitle: scoreboard.target !== null ? `Chasing ${scoreboard.target} vs ${scoreboard.bowlingTeam}` : `${context.teamA} vs ${context.teamB}`,
        stats: [
          { label: 'CRR', value: scoreboard.runRate.toFixed(2), accent: 'green' },
          ...(scoreboard.target !== null ? [{ label: 'Target', value: String(scoreboard.target), accent: 'amber' as const }] : []),
          ...(scoreboard.runsNeeded !== null && scoreboard.ballsRemaining !== null
            ? [{ label: 'Need', value: `${scoreboard.runsNeeded} off ${scoreboard.ballsRemaining}`, accent: 'blue' as const }]
            : []),
          ...(scoreboard.requiredRunRate !== null
            ? [{ label: 'RRR', value: scoreboard.requiredRunRate.toFixed(2), accent: 'red' as const }]
            : []),
        ],
      };
    } else if ((q.includes('wicket') || q.includes('fow') || q.includes('fall of')) && fallOfWickets.length > 0) {
      matchStructured = {
        headline: `Fall of Wickets (${scoreboard.battingTeam})`,
        sections: [
          {
            type: 'list',
            items: fallOfWickets.map((f) => ({
              badge: `${f.wicketNumber}-${f.runs}`,
              primary: f.batter,
              secondary: `${f.overs} ov`,
            })),
          },
        ],
      };
    } else if ((q.includes('last over') || q.includes('previous over') || q.includes('highest over') || q.includes('expensive')) && overByOverRuns.length > 0) {
      const targetOver =
        q.includes('highest') || q.includes('expensive') || q.includes('most')
          ? [...overByOverRuns].sort((a, b) => b.runs - a.runs)[0]
          : overByOverRuns[overByOverRuns.length - 1];
      matchStructured = {
        headline: `Over ${targetOver.over}: ${targetOver.runs} runs`,
        stats: [
          { label: 'Runs', value: String(targetOver.runs), accent: 'green' },
          { label: 'Wickets', value: String(targetOver.wickets), accent: targetOver.wickets > 0 ? 'red' : 'neutral' },
          { label: 'Deliveries', value: targetOver.balls.join(' '), accent: 'neutral' },
        ],
      };
    } else if (q.includes('crease') || q.includes('batting now') || q.includes('striker') || q.includes('bowler')) {
      const items: Array<{ badge?: string; primary: string; secondary?: string }> = [];
      if (context.currentStriker) {
        items.push({ badge: 'BAT*', primary: context.currentStriker.name, secondary: `${context.currentStriker.runs} (${context.currentStriker.ballsFaced})` });
      }
      if (context.currentNonStriker) {
        items.push({ badge: 'BAT', primary: context.currentNonStriker.name, secondary: `${context.currentNonStriker.runs} (${context.currentNonStriker.ballsFaced})` });
      }
      if (context.currentBowler) {
        items.push({ badge: 'BWL', primary: context.currentBowler.name, secondary: `${context.currentBowler.wickets}/${context.currentBowler.runsConceded} (${context.currentBowler.overs})` });
      }
      if (items.length > 0) {
        matchStructured = { headline: 'At the Crease', sections: [{ type: 'list', items }] };
      }
    }
  }

  return {
    answer: matchAnswer,
    grounded: true,
    scope: 'match',
    source: isGenericFallback ? undefined : 'instant',
    structured: matchStructured,
  };
}
