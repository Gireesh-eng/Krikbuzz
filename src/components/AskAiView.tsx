import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  CircleNotch,
  Gauge,
  Lightning,
  Microphone,
  MicrophoneSlash,
  Sparkle,
  Target,
  Trash,
  TrendDown,
  Trophy,
} from '@phosphor-icons/react';
import { api, ApiError } from '../lib/api';
import type { MatchContext } from '../shared/types';

interface AskAiViewProps {
  matchId: string;
  context?: MatchContext | null;
}

interface QaItem {
  id: string;
  question: string;
  answer: string;
  snapshot: string | null;
  createdAt: string;
}

const STARTER_PROMPTS = [
  { label: 'Top scorer', query: 'Who is the top scorer?', icon: Trophy },
  { label: 'Run rate & target', query: 'What is the current run rate?', icon: Gauge },
  { label: 'Best bowler', query: 'Who is the best bowler?', icon: Target },
  { label: 'Fall of wickets', query: 'Show fall of wickets', icon: TrendDown },
  { label: 'Highest over', query: 'Which was the highest scoring over?', icon: Lightning },
];

const FOLLOW_UPS = [
  'Who is at the crease?',
  'Last over summary',
  'Top scorer',
  'Fall of wickets',
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function AskAiView({ matchId, context }: AskAiViewProps) {
  const [question, setQuestion] = useState('');
  const [items, setItems] = useState<QaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const liveSnapshotLabel = context?.scoreboard
    ? `${context.scoreboard.battingTeam} ${context.scoreboard.runs}/${context.scoreboard.wickets} · ${context.scoreboard.overs} ov`
    : null;

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.askMatch(matchId, trimmed);
      setItems((prev) => [
        {
          id: `${Date.now()}`,
          question: trimmed,
          answer: res.answer,
          snapshot: liveSnapshotLabel,
          createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...prev,
      ]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to query match stats right now.');
    } finally {
      setLoading(false);
    }
  }

  function handleVoiceToggle() {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setError('Voice input is not supported in this browser.');
      return;
    }

    setError(null);
    const recognition = new SpeechCtor();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setQuestion(transcript);
        submitQuestion(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setError('Could not capture voice input. Try typing your question.');
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  return (
    <section aria-label="Ask the Match grounded Q&A" className="animate-kb-view kb-sheet overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[#F0F0F3] px-4 py-4 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B1F17] text-[#74E0A8]">
            <Sparkle size={18} weight="fill" />
          </span>
          <div>
            <h2 className="font-display text-base font-extrabold leading-tight tracking-[-0.02em] text-[#1C1C1C]">
              Ask the Match
            </h2>
            <p className="text-[11px] text-[#696969]">
              Grounded live scorecard answers
            </p>
          </div>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={() => setItems([])}
            className="kb-chip min-h-[32px] px-3 text-[11px]"
          >
            <Trash size={13} weight="bold" />
            Clear
          </button>
        )}
      </div>

      {/* Zomato search-bar style prompt dock */}
      <div className="border-b border-[#F0F0F3] bg-[#FAFAFC] px-4 py-4 sm:px-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuestion(question);
          }}
          className="flex items-center gap-2 rounded-2xl border border-[#E2E2E7] bg-white p-1.5 shadow-[0_2px_10px_-4px_rgba(28,28,28,0.06)] transition-all focus-within:border-[#0D5C3E] focus-within:ring-3 focus-within:ring-[#0D5C3E]/12"
        >
          <label htmlFor="ask-match-input" className="sr-only">
            Ask a question about this match
          </label>
          <input
            id="ask-match-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask scores, players, overs..."
            className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-[#1C1C1C] placeholder:text-[#8A8F98] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleVoiceToggle}
            aria-label={listening ? 'Stop voice input' : 'Ask with voice'}
            title={listening ? 'Stop listening' : 'Voice question'}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all active:scale-90 ${
              listening
                ? 'bg-[#FFF1F2] text-[#E23744]'
                : 'text-[#5E636E] hover:bg-[#F4F4F6] hover:text-[#1C1C1C]'
            }`}
          >
            {listening ? (
              <MicrophoneSlash size={18} weight="fill" />
            ) : (
              <Microphone size={18} weight="regular" />
            )}
          </button>
          <button
            type="submit"
            disabled={loading || !question.trim()}
            aria-label="Ask question"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0D5C3E] text-white transition-all hover:bg-[#106c49] active:scale-90 disabled:opacity-35"
          >
            {loading ? (
              <CircleNotch size={16} weight="bold" className="animate-spin" />
            ) : (
              <ArrowRight size={16} weight="bold" />
            )}
          </button>
        </form>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-[#FBCFD3] bg-[#FFF1F2] px-3 py-2 text-xs font-medium text-[#B91C1C]"
          >
            {error}
          </div>
        )}

        {/* Zomato "What's on your mind?" quick-category cards */}
        {items.length === 0 && (
          <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {STARTER_PROMPTS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  disabled={loading}
                  onClick={() => submitQuestion(item.query)}
                  className="flex items-center gap-2.5 rounded-xl border border-[#E8E8EC] bg-white px-3.5 py-2.5 text-left shadow-[0_1px_4px_rgba(28,28,28,0.03)] transition-all hover:border-[#0D5C3E] hover:bg-[#EFF8F3]/60 active:scale-[0.98] disabled:opacity-45"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EFF8F3] text-[#0D5C3E]">
                    <Icon size={15} weight="fill" />
                  </span>
                  <span className="truncate text-xs font-bold text-[#1C1C1C]">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Answer Stream */}
      <div className="divide-y divide-[#F0F0F3]">
        {loading && (
          <div className="px-4 py-5 sm:px-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#5E636E]">
              <CircleNotch size={14} weight="bold" className="animate-spin text-[#0D5C3E]" />
              Checking live scorecard...
            </div>
            <div className="mt-3 space-y-2">
              <div className="h-3.5 w-3/4 animate-pulse rounded bg-[#ECECEF]" />
              <div className="h-3.5 w-1/2 animate-pulse rounded bg-[#F4F4F6]" />
            </div>
          </div>
        )}

        {items.length === 0 && !loading ? (
          <div className="px-5 py-9 text-center">
            <p className="text-sm font-bold text-[#1C1C1C]">Ask any match stat</p>
            <p className="mt-1 text-xs text-[#696969]">
              Tap a quick card, type a question, or use voice.
            </p>
          </div>
        ) : (
          items.map((item, idx) => (
            <article key={item.id} className="animate-kb-view px-4 py-4 sm:px-5 sm:py-5">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-[15px] font-bold tracking-[-0.015em] text-[#1C1C1C]">
                  {item.question}
                </h3>
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-[#8A8F98]">
                  {item.createdAt}
                </span>
              </div>

              <p className="mt-2 text-sm leading-[1.6] text-[#2A2D32]">{item.answer}</p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFF8F3] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#0D5C3E]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#0D5C3E]" aria-hidden="true" />
                  Live scorecard{item.snapshot ? ` · ${item.snapshot}` : ''}
                </span>
              </div>

              {idx === 0 && (
                <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-[#F0F0F3] pt-3">
                  {FOLLOW_UPS.map((fp) => (
                    <button
                      key={fp}
                      type="button"
                      disabled={loading}
                      onClick={() => submitQuestion(fp)}
                      className="kb-chip min-h-[30px] px-3 py-1 text-[11px]"
                    >
                      {fp}
                    </button>
                  ))}
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}
