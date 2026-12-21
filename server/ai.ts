import { GoogleGenAI } from '@google/genai';
import {
  answerMatchQuestionDeterministically,
  buildDeterministicCommentary,
} from '../src/shared/cricket';
import type { BallRecord, MatchContext } from '../src/shared/types';
import { LLM_VIEWER_IDLE_WINDOW_MS } from './config';

// Shared Gemini client initialized strictly server-side per SDK guidelines
const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || '';
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const MODEL = 'gemini-helium';

const PROFANITY_PATTERNS: RegExp[] = [
  /\b(idiot|moron|stupid|dumbass|asshole|bastard|bitch|fuck|fucking|shit|cunt|slut|whore|nigger|faggot|retard|kys|kill yourself|die bitch)\b/i,
  /\b(shut up|loser|trash human|hate all)\b/i,
];

let lastApiActivityAt = Date.now();
let activeViewerCountGetter: () => number = () => 0;

export function registerViewerCountGetter(fn: () => number): void {
  activeViewerCountGetter = fn;
}

export function touchApiActivity(): void {
  lastApiActivityAt = Date.now();
}

export function isLlmActiveForCommentary(): boolean {
  if (!ai) return false;
  if (activeViewerCountGetter() > 0) return true;
  return Date.now() - lastApiActivityAt <= LLM_VIEWER_IDLE_WINDOW_MS;
}

async function callGeminiText(params: {
  systemInstruction: string;
  input: string;
  thinkingLevel?: 'minimal' | 'low' | 'medium';
  timeoutMs?: number;
}): Promise<string | null> {
  if (!ai) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 6000);
  try {
    const interaction = await Promise.race([
      ai.interactions.create({
        model: MODEL,
        input: params.input,
        system_instruction: params.systemInstruction,
        generation_config: {
          thinking_level: params.thinkingLevel ?? 'minimal',
        },
        store: false,
      }),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener('abort', () => reject(new Error('LLM timeout')));
      }),
    ]);
    const text = interaction.output_text?.trim();
    return text || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateLiveCommentary(ball: BallRecord): Promise<string> {
  const fallback = buildDeterministicCommentary(ball);
  if (!isLlmActiveForCommentary()) {
    return fallback;
  }
  const ballLabel = `${ball.over - 1}.${ball.ballInOver}`;
  const structuredPayload = {
    delivery: ballLabel,
    batter: ball.batter,
    bowler: ball.bowler,
    runsBatter: ball.runsBatter,
    runsExtras: ball.runsExtras,
    extraType: ball.extraType,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    scoreAfterBall: `${ball.scoreboard.battingTeam} ${ball.scoreboard.runs}/${ball.scoreboard.wickets} (${ball.scoreboard.overs})`,
  };
  const output = await callGeminiText({
    systemInstruction:
      'You are an energetic live cricket commentator. Write exactly ONE crisp sentence (max 22 words) describing this delivery strictly using the JSON fields provided. Never invent fielding positions, speeds, or facts not in the JSON.',
    input: JSON.stringify(structuredPayload),
    thinkingLevel: 'minimal',
    timeoutMs: 4000,
  });
  return output ? output.replace(/^["']|["']$/g, '').trim() : fallback;
}

export async function answerMatchQuestion(
  question: string,
  context: MatchContext
): Promise<{ answer: string; grounded: boolean }> {
  const fallback = answerMatchQuestionDeterministically(question, context);
  if (!ai) {
    return { answer: fallback, grounded: true };
  }
  const compactContext = {
    title: context.title,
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

  const systemInstruction =
    'You are a cricket stats assistant. Answer ONLY using the provided JSON data. Never invent, estimate, or extrapolate any number or fact. If the answer cannot be determined from the JSON (e.g., weather, player biography, historical career stats, future outcomes), explicitly refuse and state that the match data does not contain that information. Keep answers concise (1-3 sentences).';

  const output = await callGeminiText({
    systemInstruction,
    input: `MatchContext JSON:\n${JSON.stringify(compactContext)}\n\nQuestion: ${question}`,
    thinkingLevel: 'low',
    timeoutMs: 7000,
  });

  return { answer: output || fallback, grounded: true };
}

const SPAM_LINK_PATTERN = /(https?:\/\/\S+|www\.\S+)/i;

export async function moderateChatMessage(text: string): Promise<{ allowed: boolean; reason?: string }> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Message cannot be empty.' };
  }
  // Fast deterministic profanity, abuse, and spam-link guard (< 1ms — never blocks live fan chat on LLM latency)
  if (PROFANITY_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return { allowed: false, reason: 'Message blocked by moderation' };
  }
  if (SPAM_LINK_PATTERN.test(trimmed)) {
    return { allowed: false, reason: 'Links are not allowed in live match chat' };
  }
  if (/(.)\1{14,}/.test(trimmed)) {
    return { allowed: false, reason: 'Message blocked by moderation' };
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

  if (!ai) return fallback;

  const output = await callGeminiText({
    systemInstruction:
      'Summarize this completed cricket innings into EXACTLY 3 concise bullet highlights strictly grounded in the JSON stats. Do not invent any facts. Output each bullet on a new line without bullet symbols or markdown.',
    input: JSON.stringify({
      innings: context.scoreboard.innings,
      scoreboard: context.scoreboard,
      battingStats: context.battingStats.slice(0, 6),
      bowlingStats: context.bowlingStats.slice(0, 6),
      overByOverRuns: context.overByOverRuns,
    }),
    thinkingLevel: 'minimal',
    timeoutMs: 5000,
  });

  if (!output) return fallback;
  const lines = output
    .split('\n')
    .map((l) => l.replace(/^[-•*\d.)\s]+/, '').trim())
    .filter(Boolean);
  return lines.length >= 3 ? lines.slice(0, 3) : fallback;
}
