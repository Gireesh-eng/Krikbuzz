import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Broadcast,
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
  X,
} from '@phosphor-icons/react';
import type { AskScope } from '../shared/tournament-qa';

export type AskThreadItem =
  | {
      kind: 'qa';
      id: string;
      question: string;
      answer: string;
      matchTitle: string | null;
      snapshot: string | null;
      scope: AskScope;
      clarifyingOptions?: string[];
      createdAt: string;
    }
  | {
      kind: 'divider';
      id: string;
      label: string;
      createdAt: string;
    };

interface AskAiViewProps {
  items: AskThreadItem[];
  draft: string;
  onDraftChange: (next: string) => void;
  loading: boolean;
  error: string | null;
  lastFailedQuestion: string | null;
  onSubmitQuestion: (questionText: string, opts?: { fromChip?: boolean }) => void;
  onClear: () => void;
  onClearError: () => void;
  transitionNotice: string | null;
  onDismissNotice: () => void;
}

const STARTER_PROMPTS = [
  { label: 'Past champions', query: 'List all past champions', icon: Trophy },
  { label: 'Season Orange Cap', query: 'Who holds the Orange Cap this season?', icon: Lightning },
  { label: 'Top scorer', query: 'Who is the top scorer?', icon: Gauge },
  { label: 'Best bowler', query: 'Who is the best bowler?', icon: Target },
  { label: 'Points table', query: 'Show current points table', icon: TrendDown },
];

const FOLLOW_UPS = [
  'List all past champions',
  'Season Orange Cap',
  'Season Purple Cap',
  'Points table',
];

function scopeBadgeLabel(
  scope: AskScope,
  snapshot: string | null,
  matchTitle: string | null
): string {
  if (scope === 'clarify') return 'Needs clarification';
  if (scope === 'tournament') return 'Tournament history';
  if (scope === 'season') return 'Season stats';
  const parts = ['Live scorecard'];
  if (matchTitle) parts.push(matchTitle);
  if (snapshot) parts.push(snapshot);
  return parts.join(', ');
}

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

export function AskAiView({
  items,
  draft,
  onDraftChange,
  loading,
  error,
  lastFailedQuestion,
  onSubmitQuestion,
  onClear,
  onClearError,
  transitionNotice,
  onDismissNotice,
}: AskAiViewProps) {
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const hasQaItems = items.some((item) => item.kind === 'qa');
  const latestQaId = items.find((item) => item.kind === 'qa')?.id ?? null;
  const visibleError = voiceError || error;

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
      setVoiceError('Voice input is not supported in this browser.');
      return;
    }

    setVoiceError(null);
    onClearError();
    const recognition = new SpeechCtor();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        onDraftChange(transcript);
        onSubmitQuestion(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setVoiceError('Could not capture voice input. Try typing your question.');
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
      onDraftChange('');
      setVoiceError(null);
      onClearError();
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
              Live match and tournament stats
            </p>
          </div>
        </div>

        {hasQaItems && (
          <button
            type="button"
            onClick={() => {
              setVoiceError(null);
              onClear();
            }}
            aria-label="Clear answers"
            className="kb-chip min-h-[36px] px-3 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E]"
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
            setVoiceError(null);
            onSubmitQuestion(draft);
          }}
          className="flex items-center gap-1.5 rounded-2xl border border-black/16 bg-white p-1.5 shadow-[0_2px_10px_-4px_rgba(16,24,32,0.08)] transition-[border-color,box-shadow] focus-within:border-[#0D5C3E] focus-within:ring-3 focus-within:ring-[#0D5C3E]/12"
        >
          <label htmlFor="ask-match-input" className="sr-only">
            Ask a question about this match
          </label>
          <input
            id="ask-match-input"
            type="text"
            value={draft}
            onChange={(e) => {
              if (voiceError) setVoiceError(null);
              onDraftChange(e.target.value);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Ask about this match or past seasons..."
            className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-sm text-[#1A1D21] placeholder:text-[#5F6672] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleVoiceToggle}
            aria-label={listening ? 'Stop voice input' : 'Ask with voice'}
            aria-pressed={listening}
            title={listening ? 'Stop listening' : 'Voice question'}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-[background-color,color,transform] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] ${
              listening
                ? 'bg-[#FFF1F2] text-[#D92D3A]'
                : 'text-[#4A515D] hover:bg-[#F4F4F6] hover:text-[#1A1D21]'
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
            disabled={loading || !draft.trim()}
            aria-label="Send question"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0D5C3E] text-white transition-[background-color,transform] hover:bg-[#14734D] active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1D21]"
          >
            {loading ? (
              <CircleNotch size={16} weight="bold" className="animate-spin" aria-hidden="true" />
            ) : (
              <ArrowRight size={16} weight="bold" aria-hidden="true" />
            )}
          </button>
        </form>

        {transitionNotice && (
          <div
            role="status"
            aria-live="polite"
            className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#0D5C3E]/20 bg-[#EFF8F3] px-3 py-2 text-xs font-medium text-[#0D5C3E]"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Broadcast size={14} weight="fill" className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 break-words">{transitionNotice}</span>
            </div>
            <button
              type="button"
              onClick={onDismissNotice}
              aria-label="Dismiss new match notice"
              className="shrink-0 rounded-lg p-1 text-[#0D5C3E] transition-colors hover:bg-[#0D5C3E]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E]"
            >
              <X size={13} weight="bold" aria-hidden="true" />
            </button>
          </div>
        )}

        {listening && (
          <p role="status" aria-live="polite" className="mt-2 text-[11px] font-semibold text-[#E23744]">
            Listening for your question. Press Escape to cancel.
          </p>
        )}

        {visibleError && (
          <div
            role="alert"
            className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#FBCFD3] bg-[#FFF1F2] px-3 py-2 text-xs font-medium text-[#B91C1C]"
          >
            <span className="min-w-0 flex-1">{visibleError}</span>
            {!voiceError && lastFailedQuestion && (
              <button
                type="button"
                onClick={() => onSubmitQuestion(lastFailedQuestion, { fromChip: true })}
                className="shrink-0 rounded-lg border border-[#F5B4BA] bg-white px-2.5 py-1 text-[11px] font-bold text-[#B91C1C] transition-colors hover:bg-[#FFE4E6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Compact 2-column quick questions on mobile */}
        {!hasQaItems && (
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
                  onClick={() => onSubmitQuestion(item.query, { fromChip: true })}
                  className={`flex min-h-[44px] items-center gap-2 rounded-xl border border-black/14 bg-white px-2.5 py-2 text-left shadow-[0_1px_3px_rgba(16,24,32,0.04)] transition-[background-color,border-color,transform] hover:border-[#0D5C3E] hover:bg-[#EAF4EF]/60 active:scale-[0.98] disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E] sm:px-3 ${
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

        {!hasQaItems && !loading ? (
          <div className="px-4 py-5 text-center sm:px-5 sm:py-7">
            <p className="text-[13px] font-bold text-[#1C1C1C]">Ask any match stat</p>
            <p className="mt-0.5 text-[11px] text-[#5E636E]">
              Tap a quick question above, type your own, or use voice.
            </p>
          </div>
        ) : (
          items.map((item) => {
            if (item.kind === 'divider') {
              return (
                <div
                  key={item.id}
                  role="separator"
                  aria-label={item.label}
                  className="flex items-center gap-3 bg-[#FAFAFC] px-4 py-2.5 sm:px-5"
                >
                  <span className="h-px flex-1 bg-black/10" aria-hidden="true" />
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold text-[#0D5C3E]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#0D5C3E]" aria-hidden="true" />
                    {item.label}
                  </span>
                  <span className="h-px flex-1 bg-black/10" aria-hidden="true" />
                </div>
              );
            }

            const isLatestQa = item.id === latestQaId;
            return (
              <article key={item.id} className="animate-kb-view px-4 py-4 sm:px-5 sm:py-5">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-[15px] font-bold tracking-[-0.015em] text-[#1C1C1C]">
                    {item.question}
                  </h3>
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-[#5F6672]">
                    {item.createdAt}
                  </span>
                </div>

                <p className="mt-2 text-sm leading-[1.6] text-[#2A2D32]">{item.answer}</p>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                      item.scope === 'clarify'
                        ? 'text-[#9A5B00]'
                        : item.scope === 'tournament' || item.scope === 'season'
                        ? 'text-[#1D4ED8]'
                        : 'text-[#0D5C3E]'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        item.scope === 'clarify'
                          ? 'bg-[#D97706]'
                          : item.scope === 'tournament' || item.scope === 'season'
                          ? 'bg-[#1D4ED8]'
                          : 'bg-[#0D5C3E]'
                      }`}
                      aria-hidden="true"
                    />
                    {scopeBadgeLabel(item.scope, item.snapshot, item.matchTitle)}
                  </span>
                </div>

                {item.clarifyingOptions && item.clarifyingOptions.length > 0 && isLatestQa && (
                  <div
                    className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-black/10 pt-3"
                    role="group"
                    aria-label="Clarifying options"
                  >
                    {item.clarifyingOptions.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        disabled={loading}
                        onClick={() => onSubmitQuestion(opt, { fromChip: true })}
                        className="rounded-xl border border-[#0D5C3E]/30 bg-[#EFF8F3] px-3 py-1.5 text-xs font-bold text-[#0D5C3E] transition-colors hover:bg-[#0D5C3E] hover:text-white disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E]"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}

                {isLatestQa && (!item.clarifyingOptions || item.clarifyingOptions.length === 0) && (
                  <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-black/10 pt-3">
                    {FOLLOW_UPS.map((fp) => (
                      <button
                        key={fp}
                        type="button"
                        disabled={loading}
                        onClick={() => onSubmitQuestion(fp, { fromChip: true })}
                        className="kb-chip min-h-[36px] px-3 py-1 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E]"
                      >
                        {fp}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
