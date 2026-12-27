import { GoogleGenAI } from '@google/genai';
import { buildDeterministicCommentary } from '../src/shared/cricket';
import type { TournamentState } from '../src/shared/tournament';
import {
  answerQuestionDeterministically,
  buildCompactTournamentContext,
  isGenericDeterministicAnswer,
  isStrictAmbiguousQuestion,
  type AskResponsePayload,
  type AskScope,
  type AskStructuredContent,
} from '../src/shared/tournament-qa';
import type { BallRecord, MatchContext } from '../src/shared/types';

// Shared Gemini client initialized strictly server-side per SDK guidelines
const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || '';
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// Dedicated models: gemini-helium handles user-initiated Ask AI (preserves quota & handles typos/natural phrasing)
const ASK_MODEL = 'gemini-helium';
const MODERATION_MODEL = 'gemini-3.5-flash-lite';
const QUOTA_COOLDOWN_MS = 5 * 60_000;
const TIMEOUT_COOLDOWN_MS = 60_000;
const modelCooldownUntil = new Map<string, number>();
const modelConsecutiveTimeouts = new Map<string, number>();

function isModelAvailable(model: string): boolean {
  if (!ai) return false;
  return Date.now() >= (modelCooldownUntil.get(model) ?? 0);
}

const PROFANITY_PATTERNS: RegExp[] = [
  /\b(idiot|moron|stupid|dumbass|asshole|bastard|bitch|fuck|fucking|shit|cunt|slut|whore|nigger|faggot|retard|kys|kill yourself|die bitch)\b/i,
  /\b(shut up|loser|trash human|hate all)\b/i,
];

export function registerViewerCountGetter(_fn: () => number): void {
  // Retained for backward compatibility with server wiring
}

export function touchApiActivity(): void {
  // Retained for backward compatibility with server wiring
}

export function isLlmActiveForCommentary(): boolean {
  return false;
}

async function callGeminiText(params: {
  model: string;
  systemInstruction: string;
  input: string;
  timeoutMs?: number;
  thinkingLevel?: 'minimal' | 'low' | 'medium';
}): Promise<string | null> {
  if (!isModelAvailable(params.model)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 8000);
  try {
    const interaction = await Promise.race([
      ai!.interactions.create({
        model: params.model,
        input: params.input,
        system_instruction: params.systemInstruction,
        store: false,
        ...(params.thinkingLevel
          ? { generation_config: { thinking_level: params.thinkingLevel } }
          : {}),
      }),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener('abort', () => reject(new Error('LLM timeout')));
      }),
    ]);
    const text = interaction.output_text?.trim();
    modelConsecutiveTimeouts.set(params.model, 0);
    return text || null;
  } catch (err) {
    const status = (err as { status?: number } | null)?.status;
    const msg = err instanceof Error ? err.message : String(err);
    if (status === 429 || msg.includes('429') || /rate limit|quota/i.test(msg)) {
      modelCooldownUntil.set(params.model, Date.now() + QUOTA_COOLDOWN_MS);
      modelConsecutiveTimeouts.set(params.model, 0);
      console.warn(`[ai] Rate limit hit on ${params.model} — pausing for 5m.`);
    } else if (status === 404 || /not found|model.*does not exist/i.test(msg)) {
      modelCooldownUntil.set(params.model, Date.now() + QUOTA_COOLDOWN_MS);
      modelConsecutiveTimeouts.set(params.model, 0);
      console.warn(`[ai] Model ${params.model} unavailable (404) — pausing for 5m.`);
    } else if (msg === 'LLM timeout') {
      const nextCount = (modelConsecutiveTimeouts.get(params.model) ?? 0) + 1;
      if (nextCount >= 2) {
        modelCooldownUntil.set(params.model, Date.now() + TIMEOUT_COOLDOWN_MS);
        modelConsecutiveTimeouts.set(params.model, 0);
        console.warn(`[ai] Repeated timeouts on ${params.model} — pausing for 60s.`);
      } else {
        modelConsecutiveTimeouts.set(params.model, nextCount);
      }
    } else {
      console.warn(`[ai] ${params.model} request failed:`, msg.slice(0, 140));
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateLiveCommentary(ball: BallRecord): Promise<string> {
  // Keep 24/7 ball-by-ball commentary deterministic so background ticks never exhaust Ask AI's Gemini quota
  return buildDeterministicCommentary(ball);
}

const VALID_SCOPES = new Set<AskScope>(['match', 'season', 'tournament', 'clarify']);

function parseAiAskJson(raw: string): AskResponsePayload | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    if (typeof obj.answer !== 'string' || !obj.answer.trim()) return null;
    const scopeRaw = typeof obj.scope === 'string' ? obj.scope : 'match';
    const scope: AskScope = VALID_SCOPES.has(scopeRaw as AskScope) ? (scopeRaw as AskScope) : 'match';
    const options = Array.isArray(obj.clarifyingOptions)
      ? obj.clarifyingOptions
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim())
          .slice(0, 4)
      : undefined;
    const bullets = Array.isArray(obj.bullets)
      ? obj.bullets
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim())
          .slice(0, 8)
      : undefined;
    const headline =
      typeof obj.headline === 'string' && obj.headline.trim() ? obj.headline.trim() : undefined;
    const structured: AskStructuredContent | undefined =
      headline || (bullets && bullets.length > 0)
        ? {
            headline,
            sections:
              bullets && bullets.length > 0 ? [{ type: 'bullets', items: bullets }] : undefined,
          }
        : undefined;
    return {
      answer: obj.answer.trim(),
      grounded: true,
      scope,
      source: 'ai',
      structured,
      clarifyingOptions: options && options.length > 0 ? options : undefined,
    };
  } catch {
    return null;
  }
}

export async function answerMatchQuestion(
  question: string,
  context: MatchContext,
  tournament?: TournamentState | null,
  liveBalls: BallRecord[] = []
): Promise<AskResponsePayload> {
  const deterministic = answerQuestionDeterministically({
    question,
    context,
    tournament,
    liveBalls,
  });

  // Fast-path: return instant, 100% grounded answers immediately for strict ambiguous chips
  // and confident deterministic matches; let Gemini handle open-ended/fallback questions when available.
  if (
    isStrictAmbiguousQuestion(question) ||
    (deterministic.scope !== 'clarify' && !isGenericDeterministicAnswer(deterministic))
  ) {
    return { ...deterministic, source: 'instant' };
  }

  // Only invoke Gemini for open-ended/freeform questions that the deterministic engine could not directly answer
  if (!isModelAvailable(ASK_MODEL)) {
    return {
      ...deterministic,
      source: isGenericDeterministicAnswer(deterministic) ? undefined : 'instant',
    };
  }

  const compactMatch = {
    title: context.title,
    teamA: context.teamA,
    teamB: context.teamB,
    status: context.status,
    resultText: context.resultText,
    scoreboard: context.scoreboard,
    innings1Score: context.innings1Score,
    currentStriker: context.currentStriker,
    currentNonStriker: context.currentNonStriker,
    currentBowler: context.currentBowler,
    battingStats: context.battingStats,
    bowlingStats: context.bowlingStats,
    fallOfWickets: context.fallOfWickets,
    overByOverRuns: context.overByOverRuns,
    recentBalls: context.recentBalls.map((b) => ({
      seq: b.seq,
      over: b.over,
      ballInOver: b.ballInOver,
      batter: b.batter,
      bowler: b.bowler,
      totalRuns: b.totalRuns,
      extraType: b.extraType,
      isWicket: b.isWicket,
      wicketType: b.wicketType,
    })),
  };

  const seasonHintMatch = question.match(/\bseason\s*(\d+)\b|\bs(\d+)\b/i);
  const requestedSeasonHint = seasonHintMatch ? Number(seasonHintMatch[1] || seasonHintMatch[2]) : null;

  const compactTournament = tournament
    ? buildCompactTournamentContext({
        tournament,
        liveBalls,
        liveTeamA: context.teamA,
        liveTeamB: context.teamB,
        requestedSeasonHint: Number.isInteger(requestedSeasonHint) ? requestedSeasonHint : null,
      })
    : null;

  const systemInstruction = [
    'You are the grounded cricket stats assistant for the Krikbuzz Live Champions T5 Cup (5-over-per-innings T5 format).',
    'Answer EVERY user question about the live match, current season leaders/players/fixtures/venues, squads/captains/wicketkeepers, points table, and ALL past tournament seasons accurately using ONLY the provided MatchContext JSON and TournamentContext JSON.',
    'For completed seasons with full event archives (hasFullEventArchive=true), use finalScorecard, semiFinals, matchResults, finalStandings, records (highestScore, mostSixes, mostFours, mostBoundaries, bestStrikeRate, bestEconomy, bestFigures, highestTeamTotal, lowestTeamTotal), orangeCap, purpleCap, topBatters, and topBowlers.',
    'Understand typos, missing spaces (e.g. "newzeland" means New Zealand, "ind" means India, "sa" means South Africa, "s2" means Season 2), informal grammar, and phrasing variations effortlessly.',
    'You have NO direct database access; all allowed read-only data is inside the JSON.',
    'When answering which season(s) a team won, list the exact season numbers in ascending order and who they beat (and mention if they won 0 titles or finished runner-up).',
    'If a question asks for player stats, awards, or match scorecards that are missing from a season record, honestly state what is available in the JSON and NEVER invent or guess numbers.',
    'If a question is genuinely ambiguous (missing whether the user means this live match, the current season, or a past season), ask one short clarifying question with scope "clarify" and 2 to 4 concise clickable clarifyingOptions.',
    'If a question asks about unrelated topics or external real-world cricket history (e.g. weather, 2011 World Cup, IPL, biographies), politely explain you only have data for the live match and Champions T5 Cup archive.',
    'Do not use "#", "·", "—", or "–" characters.',
    'Reply ONLY with valid JSON: {"headline":"short 3-8 word summary","answer":"1-2 clear concise sentences","bullets":["optional short key stat lines"],"scope":"match"|"season"|"tournament"|"clarify","clarifyingOptions":["optional short follow-up"]}.',
  ].join(' ');

  const output = await callGeminiText({
    model: ASK_MODEL,
    systemInstruction,
    input: JSON.stringify({
      matchContext: compactMatch,
      tournamentContext: compactTournament
        ? {
            ...compactTournament,
            // Trim bulky historical arrays unless user explicitly asked about a season
            pastChampions: compactTournament.pastChampions.map((c) =>
              requestedSeasonHint === c.season
                ? c
                : {
                    season: c.season,
                    champion: c.champion,
                    runnerUp: c.runnerUp,
                    summary: c.summary,
                    orangeCap: c.orangeCap,
                    purpleCap: c.purpleCap,
                    topBatters: c.topBatters,
                    topBowlers: c.topBowlers,
                    hasArchivedPlayerStats: c.hasArchivedPlayerStats,
                    hasFullEventArchive: c.hasFullEventArchive,
                  }
            ),
          }
        : null,
      question,
    }),
    timeoutMs: 6000,
    thinkingLevel: 'minimal',
  });

  if (!output) {
    return {
      ...deterministic,
      source: isGenericDeterministicAnswer(deterministic) ? undefined : 'instant',
    };
  }
  const parsed = parseAiAskJson(output);
  if (parsed) return parsed;
  const cleanPlain = output
    .replace(/^[`"']+|[`"']+$/g, '')
    .replace(/[#·—–]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (cleanPlain && !cleanPlain.startsWith('{')) {
    return { answer: cleanPlain, grounded: true, scope: deterministic.scope, source: 'ai' };
  }
  return {
    ...deterministic,
    source: isGenericDeterministicAnswer(deterministic) ? undefined : 'instant',
  };
}

const SPAM_LINK_PATTERN = /(https?:\/\/\S+|www\.\S+)/i;
const SAFE_QUICK_REACTIONS = new Set([
  'what a shot!',
  'huge wicket right there!',
  'momentum swinging fast this over.',
  'super bowling, great line.',
]);

export async function moderateChatMessage(text: string): Promise<{ allowed: boolean; reason?: string }> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Message cannot be empty.' };
  }
  // Fast deterministic profanity, abuse, and spam-link guard (< 1ms)
  if (PROFANITY_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return { allowed: false, reason: 'Message blocked by moderation' };
  }
  if (SPAM_LINK_PATTERN.test(trimmed)) {
    return { allowed: false, reason: 'Links are not allowed in live match chat' };
  }
  if (/(.)\1{14,}/.test(trimmed)) {
    return { allowed: false, reason: 'Message blocked by moderation' };
  }

  // Built-in quick reaction chips are pre-approved so tapping them never waits on LLM latency
  if (SAFE_QUICK_REACTIONS.has(trimmed.toLowerCase())) {
    return { allowed: true };
  }

  // AI moderation for freeform user messages (UI already shows 0ms optimistic render & rolls back cleanly on 422)
  if (isModelAvailable(MODERATION_MODEL) && trimmed.length >= 6) {
    const verdict = await callGeminiText({
      model: MODERATION_MODEL,
      systemInstruction:
        'You are a strict sports fan-chat moderator. Reply with exactly "ALLOW" or "BLOCK". Block hate speech, slurs, harassment, threats, xenophobia, spam links, or abusive insults. Allow normal cricket banter, cheers, frustration about dropped catches, and match predictions.',
      input: trimmed,
      timeoutMs: 4000,
    });
    if (verdict && verdict.toUpperCase().startsWith('BLOCK')) {
      return { allowed: false, reason: 'Message blocked by moderation' };
    }
  }

  return { allowed: true };
}

export async function generateInningsSummary(context: MatchContext): Promise<string[]> {
  const topBat = [...context.battingStats].sort((a, b) => b.runs - a.runs)[0];
  const bestBowl = [...context.bowlingStats].sort(
    (a, b) => b.wickets - a.wickets || a.economy - b.economy
  )[0];
  const bestOver = [...context.overByOverRuns].sort((a, b) => b.runs - a.runs)[0];

  const fallback: string[] = [
    `${context.scoreboard.battingTeam} posted ${context.scoreboard.runs}/${context.scoreboard.wickets} in ${context.scoreboard.overs} overs at a run rate of ${context.scoreboard.runRate.toFixed(2)}.`,
    topBat
      ? `${topBat.name} led the batting with ${topBat.runs} runs off ${topBat.ballsFaced} balls (${topBat.fours}x4, ${topBat.sixes}x6).`
      : 'No standout batting score was recorded.',
    bestBowl
      ? `${bestBowl.name} returned ${bestBowl.wickets}/${bestBowl.runsConceded} (${bestBowl.overs} ov, econ ${bestBowl.economy})${bestOver ? `; Over ${bestOver.over} was the biggest with ${bestOver.runs} runs.` : '.'}`
      : 'Bowling figures remained economical across the innings.',
  ];

  if (!isModelAvailable(MODERATION_MODEL)) return fallback;

  const output = await callGeminiText({
    model: MODERATION_MODEL,
    systemInstruction:
      'Summarize this completed cricket innings into EXACTLY 3 concise bullet highlights strictly grounded in the JSON stats. Format run rates to 2 decimal places (e.g. 14.00). Do not invent any facts. Output each bullet on a new line without bullet symbols or markdown.',
    input: JSON.stringify({
      innings: context.scoreboard.innings,
      scoreboard: context.scoreboard,
      battingStats: context.battingStats.slice(0, 6),
      bowlingStats: context.bowlingStats.slice(0, 6),
      overByOverRuns: context.overByOverRuns,
    }),
    timeoutMs: 5000,
  });

  if (!output) return fallback;
  const lines = output
    .split('\n')
    .map((l) =>
      l
        .replace(/^[-•*\d.)\s]+/, '')
        .replace(/(run rate of\s+)(\d+(?:\.\d+)?)/gi, (_, prefix, num) => `${prefix}${Number(num).toFixed(2)}`)
        .trim()
    )
    .filter(Boolean);
  return lines.length >= 3 ? lines.slice(0, 3) : fallback;
}
