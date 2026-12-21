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
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const liveSnapshotLabel = context?.scoreboard
    ? `${context.scoreboard.battingTeam} ${context.scoreboard.runs}/${context.scoreboard.wickets} (${context.scoreboard.overs} ov)`
    : null;

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);
    setLastFailedQuestion(null);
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
      setLastFailedQuestion(trimmed);
      setError(err instanceof ApiError ? err.message : 'Unable to check match stats right now.');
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

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      if (listening && recognitionRef.current) {
        recognitionRef.current.stop();
        setListening(false);
      }
      setQuestion('');
      setError(null);
      setLastFailedQuestion(null);
    }
  }

  return (
    <section aria-label="Ask the Match grounded Q&A" className="animate-kb-view kb-sheet overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-black/10 px-4 py-3 sm:px-5 sm:py-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0B1F17] text-[#74E0A8] sm:h-9 sm:w-9">
            <Sparkle size={17} weight="fill" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-[15px] font-extrabold leading-tight tracking-[-0.02em] text-[#1C1C1C] sm:text-base">
              Ask the Match
            </h2>
            <p className="truncate text-[11px] text-[#5E636E]">
              Live scorecard answers
            </p>
          </div>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setItems([]);
              setError(null);
              setLastFailedQuestion(null);
            }}
            aria-label="Clear answers"
            className="kb-chip min-h-[32px] px-3 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E]"
          >
            <Trash size={13} weight="bold" aria-hidden="true" />
            Clear
          </button>
        )}
      </div>

      {/* Prompt dock */}
      <div className="border-b border-black/10 bg-[#FAFAFC] px-3.5 py-3 sm:px-5 sm:py-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuestion(question);
          }}
          className="flex items-center gap-1.5 rounded-2xl border border-black/16 bg-white p-1.5 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.08)] transition-all focus-within:border-[#0D5C3E] focus-within:ring-3 focus-within:ring-[#0D5C3E]/12"
        >
          <label htmlFor="ask-match-input" className="sr-only">
            Ask a question about this match
          </label>
          <input
            id="ask-match-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Ask about this match..."
            className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-sm text-[#1C1C1C] placeholder:text-[#767B85] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleVoiceToggle}
            aria-label={listening ? 'Stop voice input' : 'Ask with voice'}
            aria-pressed={listening}
            title={listening ? 'Stop listening' : 'Voice question'}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] ${
              listening
                ? 'bg-[#FFF1F2] text-[#E23744]'
                : 'text-[#5E636E] hover:bg-[#F4F4F6] hover:text-[#1C1C1C]'
            }`}
          >
            {listening ? (
              <MicrophoneSlash size={18} weight="fill" aria-hidden="true" />
            ) : (
              <Microphone size={18} weight="regular" aria-hidden="true" />
            )}
          </button>
          <button
            type="submit"
            disabled={loading || !question.trim()}
            aria-label="Send question"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0D5C3E] text-white transition-all hover:bg-[#106c49] active:scale-90 disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1C1C]"
          >
            {loading ? (
              <CircleNotch size={16} weight="bold" className="animate-spin" aria-hidden="true" />
            ) : (
              <ArrowRight size={16} weight="bold" aria-hidden="true" />
            )}
          </button>
        </form>

        {listening && (
          <p role="status" aria-live="polite" className="mt-2 text-[11px] font-semibold text-[#E23744]">
            Listening for your question. Press Escape to cancel.
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#FBCFD3] bg-[#FFF1F2] px-3 py-2 text-xs font-medium text-[#B91C1C]"
          >
            <span className="min-w-0 flex-1">{error}</span>
            {lastFailedQuestion && (
              <button
                type="button"
                onClick={() => submitQuestion(lastFailedQuestion)}
                className="shrink-0 rounded-lg border border-[#F5B4BA] bg-white px-2.5 py-1 text-[11px] font-bold text-[#B91C1C] transition-colors hover:bg-[#FFE4E6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Compact 2-column quick questions on mobile */}
        {items.length === 0 && (
          <div
            role="group"
            aria-label="Quick match questions"
            className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-3"
          >
            {STARTER_PROMPTS.map((item, idx) => {
              const Icon = item.icon;
              const isLastOdd = idx === STARTER_PROMPTS.length - 1 && STARTER_PROMPTS.length % 2 === 1;
              return (
                <button
                  key={item.label}
                  type="button"
                  disabled={loading}
                  onClick={() => submitQuestion(item.query)}
                  className={`flex min-h-[44px] items-center gap-2 rounded-xl border border-black/14 bg-white px-2.5 py-2 text-left shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-all hover:border-[#0D5C3E] hover:bg-[#EFF8F3]/60 active:scale-[0.98] disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] sm:px-3 ${
                    isLastOdd ? 'col-span-2 lg:col-span-1' : ''
                  }`}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EFF8F3] text-[#0D5C3E]">
                    <Icon size={14} weight="fill" aria-hidden="true" />
                  </span>
                  <span className="text-[12px] font-bold leading-tight text-[#1C1C1C]">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Answer Stream */}
      <div className="divide-y divide-black/10" aria-live="polite" aria-busy={loading}>
        {loading && (
          <div role="status" className="px-4 py-4 sm:px-5 sm:py-5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#5E636E]">
              <CircleNotch size={14} weight="bold" className="animate-spin text-[#0D5C3E]" aria-hidden="true" />
              Checking live scorecard...
            </div>
            <div className="mt-2.5 space-y-2">
              <div className="h-3.5 w-3/4 animate-pulse rounded bg-[#ECECEF]" />
              <div className="h-3.5 w-1/2 animate-pulse rounded bg-[#F4F4F6]" />
            </div>
          </div>
        )}

        {items.length === 0 && !loading ? (
          <div className="px-4 py-5 text-center sm:px-5 sm:py-7">
            <p className="text-[13px] font-bold text-[#1C1C1C]">Ask any match stat</p>
            <p className="mt-0.5 text-[11px] text-[#5E636E]">
              Tap a quick question above, type your own, or use voice.
            </p>
          </div>
        ) : (
          items.map((item, idx) => (
            <article key={item.id} className="animate-kb-view px-4 py-4 sm:px-5 sm:py-5">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-[15px] font-bold tracking-[-0.015em] text-[#1C1C1C]">
                  {item.question}
                </h3>
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-[#6E737D]">
                  {item.createdAt}
                </span>
              </div>

              <p className="mt-2 text-sm leading-[1.6] text-[#2A2D32]">{item.answer}</p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFF8F3] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#0D5C3E]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#0D5C3E]" aria-hidden="true" />
                  Live scorecard{item.snapshot ? `, ${item.snapshot}` : ''}
                </span>
              </div>

              {idx === 0 && (
                <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-black/10 pt-3">
                  {FOLLOW_UPS.map((fp) => (
                    <button
                      key={fp}
                      type="button"
                      disabled={loading}
                      onClick={() => submitQuestion(fp)}
                      className="kb-chip min-h-[30px] px-3 py-1 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E]"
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
