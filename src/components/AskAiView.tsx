import React, { useEffect, useRef, useState } from 'react';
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
import type {
  AskScope,
  AskStatItem,
  AskStructuredContent,
  AskStructuredSection,
} from '../shared/tournament-qa';

export type AskThreadItem =
  | {
      kind: 'qa';
      id: string;
      question: string;
      answer: string;
      structured?: AskStructuredContent;
      source?: 'instant' | 'ai';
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
  { label: 'Orange Cap', query: 'Who holds the Orange Cap this season?', icon: Lightning },
  { label: 'Purple Cap', query: 'Who holds the Purple Cap this season?', icon: Sparkle },
  { label: 'Top scorer', query: 'Who is the top scorer?', icon: Gauge },
  { label: 'Best bowler', query: 'Who is the best bowler?', icon: Target },
  { label: 'Points table', query: 'Show current points table', icon: TrendDown },
];

const FOLLOW_UPS = [
  { label: 'Past champions', query: 'List all past champions' },
  { label: 'Orange Cap', query: 'Who holds the Orange Cap this season?' },
  { label: 'Purple Cap', query: 'Who holds the Purple Cap this season?' },
  { label: 'Points table', query: 'Show current points table' },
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

function statAccentClasses(accent: AskStatItem['accent']): string {
  switch (accent) {
    case 'green':
      return 'border-[#0D5C3E]/20 bg-[#EFF8F3] text-[#0D5C3E]';
    case 'amber':
      return 'border-[#D97706]/25 bg-[#FFFBEB] text-[#9A5B00]';
    case 'blue':
      return 'border-[#1D4ED8]/20 bg-[#EFF6FF] text-[#1D4ED8]';
    case 'red':
      return 'border-[#DC2626]/20 bg-[#FFF1F2] text-[#B91C1C]';
    default:
      return 'border-black/10 bg-[#F8F8FA] text-[#1C1C1C]';
  }
}

function StructuredSectionView({ section }: { section: AskStructuredSection }) {
  const [expanded, setExpanded] = useState(false);

  if (section.type === 'table') {
    const limit = section.initialRows ?? section.rows.length;
    const hasMore = section.rows.length > limit;
    const visibleRows = expanded ? section.rows : section.rows.slice(0, limit);
    return (
      <div className="mt-3 overflow-hidden rounded-xl border border-black/10 bg-white">
        {section.title && (
          <div className="border-b border-black/8 bg-[#FAFAFC] px-3 py-2 text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E636E]">
            {section.title}
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[260px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-black/8 bg-[#FAFAFC] text-[10px] font-bold uppercase tracking-[0.04em] text-[#5F6672]">
                {section.columns.map((col, idx) => {
                  const isResultCol = section.columns.length === 4 && idx === 3 && /^result$/i.test(col);
                  return (
                    <th
                      key={col}
                      className={`whitespace-nowrap px-3 py-2 ${
                        idx === section.columns.length - 1 ? 'text-right' : ''
                      } ${isResultCol ? 'hidden sm:table-cell' : ''}`}
                    >
                      {col}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6">
              {visibleRows.map((row, rIdx) => {
                const hasMobileResult =
                  section.columns.length === 4 && /^result$/i.test(section.columns[3]);
                return (
                  <tr key={rIdx} className="hover:bg-[#FAFAFC]">
                    {row.map((cell, cIdx) => {
                      const isHighlight = cIdx === section.highlightCol;
                      const isLast = cIdx === row.length - 1;
                      const isFirst = cIdx === 0;
                      const isHiddenResult = hasMobileResult && cIdx === 3;
                      return (
                        <td
                          key={cIdx}
                          className={`px-3 py-2 tabular-nums ${
                            isLast
                              ? 'text-right whitespace-nowrap'
                              : hasMobileResult && isHighlight
                              ? 'sm:whitespace-nowrap'
                              : 'whitespace-nowrap'
                          } ${isHiddenResult ? 'hidden sm:table-cell' : ''} ${
                            isHighlight
                              ? 'font-bold text-[#0D5C3E]'
                              : isFirst
                              ? 'font-semibold text-[#4A515D]'
                              : 'text-[#2A2D32]'
                          }`}
                        >
                          <div>{cell}</div>
                          {hasMobileResult && isHighlight && row[3] && (
                            <div className="mt-0.5 text-[10px] font-normal text-[#5F6672] sm:hidden">
                              {row[3].replace(/^.+\s+won\s+(by\s+|Super\s+Over)/i, 'won $1')}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {hasMore && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="w-full border-t border-black/8 bg-[#FAFAFC] px-3 py-2 text-center text-[11px] font-bold text-[#0D5C3E] transition-colors hover:bg-[#EFF8F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0D5C3E]"
          >
            {expanded
              ? 'Show fewer'
              : `Show all ${section.rows.length} rows`}
          </button>
        )}
      </div>
    );
  }

  if (section.type === 'list') {
    const limit = section.initialItems ?? section.items.length;
    const hasMore = section.items.length > limit;
    const visibleItems = expanded ? section.items : section.items.slice(0, limit);
    return (
      <div className="mt-3 overflow-hidden rounded-xl border border-black/10 bg-white">
        {section.title && (
          <div className="border-b border-black/8 bg-[#FAFAFC] px-3 py-2 text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E636E]">
            {section.title}
          </div>
        )}
        <ul className="divide-y divide-black/6 text-xs">
          {visibleItems.map((entry, idx) => (
            <li key={idx} className="flex items-center justify-between gap-2.5 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                {entry.badge && (
                  <span className="inline-flex min-w-[36px] shrink-0 items-center justify-center rounded-md bg-[#F4F4F6] px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[#4A515D]">
                    {entry.badge}
                  </span>
                )}
                <span className="truncate font-semibold text-[#1C1C1C]">{entry.primary}</span>
              </div>
              {entry.secondary && (
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#5E636E]">
                  {entry.secondary}
                </span>
              )}
            </li>
          ))}
        </ul>
        {hasMore && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="w-full border-t border-black/8 bg-[#FAFAFC] px-3 py-2 text-center text-[11px] font-bold text-[#0D5C3E] transition-colors hover:bg-[#EFF8F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0D5C3E]"
          >
            {expanded ? 'Show fewer' : `Show all ${section.items.length} items`}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-black/10 bg-[#FAFAFC] px-3.5 py-2.5">
      {section.title && (
        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E636E]">
          {section.title}
        </div>
      )}
      <ul className="space-y-1.5 text-[13px] leading-[1.5] text-[#2A2D32]">
        {section.items.map((line, idx) => (
          <li key={idx} className="flex items-start gap-2">
            <span
              className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0D5C3E]"
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 break-words">{line}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PlainTextAnswer({ text }: { text: string }) {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length > 1) {
    return (
      <div className="mt-2 space-y-1.5 text-sm leading-[1.6] text-[#2A2D32]">
        {lines.map((line, idx) => {
          const isBullet = /^[-*•]\s+/.test(line);
          const clean = line.replace(/^[-*•]\s+/, '');
          if (isBullet) {
            return (
              <div key={idx} className="flex items-start gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0D5C3E]" aria-hidden="true" />
                <span className="min-w-0 flex-1 break-words">{clean}</span>
              </div>
            );
          }
          return (
            <p key={idx} className="break-words">
              {clean}
            </p>
          );
        })}
      </div>
    );
  }

  // Split long multi-sentence single-line responses into breathable paragraphs
  if (text.length > 220) {
    const sentences = text.match(/[^.!?]+[.!?]+(?:\s|$)/g);
    if (sentences && sentences.length >= 2) {
      return (
        <div className="mt-2 space-y-1.5 text-sm leading-[1.6] text-[#2A2D32]">
          {sentences.map((s, idx) => (
            <p key={idx} className="break-words">
              {s.trim()}
            </p>
          ))}
        </div>
      );
    }
  }

  return <p className="mt-2 break-words text-sm leading-[1.6] text-[#2A2D32]">{text}</p>;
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

  // Clean up SpeechRecognition on unmount so recording never keeps running off-tab
  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    };
  }, []);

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
    try {
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setVoiceError('Could not start voice input. Try typing your question.');
    }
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
            maxLength={300}
            value={draft}
            onChange={(e) => {
              if (voiceError) setVoiceError(null);
              onDraftChange(e.target.value);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Ask this match or history..."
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
            disabled={loading || draft.trim().length < 2}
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

      {/* Answer Stream (live region scoped inside rather than wrapping stale history) */}
      <div className="divide-y divide-black/10" aria-busy={loading}>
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
                  <div className="inline-flex min-w-0 items-center gap-2 rounded-xl bg-[#F4F4F6] px-3 py-1.5">
                    <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-[0.04em] text-[#5F6672]">
                      You
                    </span>
                    <h3 className="min-w-0 break-words font-display text-[14px] font-bold tracking-[-0.01em] text-[#1C1C1C]">
                      {item.question}
                    </h3>
                  </div>
                  <span className="shrink-0 pt-1 text-[10px] font-medium tabular-nums text-[#5F6672]">
                    {item.createdAt}
                  </span>
                </div>

                {item.structured ? (
                  <div className="mt-2.5">
                    {item.structured.headline && (
                      <div className="font-display text-[15px] font-extrabold tracking-[-0.015em] text-[#0B3A27] [text-wrap:balance]">
                        {item.structured.headline}
                      </div>
                    )}
                    {item.structured.subtitle && (
                      <p className="mt-0.5 text-xs font-medium text-[#5E636E]">
                        {item.structured.subtitle}
                      </p>
                    )}
                    {item.structured.body && (
                      <p className="mt-1.5 text-[13px] leading-relaxed text-[#2A2D32]">
                        {item.structured.body}
                      </p>
                    )}
                    {item.structured.stats && item.structured.stats.length > 0 && (
                      <div
                        className={`mt-3 grid grid-cols-2 gap-2 ${
                          item.structured.stats.length === 6 ? 'sm:grid-cols-3 lg:grid-cols-6' : 'sm:grid-cols-3'
                        }`}
                      >
                        {item.structured.stats.map((stat) => (
                          <div
                            key={`${stat.label}-${stat.value}`}
                            className={`rounded-xl border px-3 py-2 last:odd:col-span-2 sm:last:odd:col-span-1 ${statAccentClasses(stat.accent)}`}
                          >
                            <div className="truncate text-[10px] font-bold uppercase tracking-[0.04em] opacity-80">
                              {stat.label}
                            </div>
                            <div className="mt-0.5 truncate text-sm font-extrabold tabular-nums">
                              {stat.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {item.structured.sections?.map((section, sIdx) => (
                      <StructuredSectionView key={sIdx} section={section} />
                    ))}
                  </div>
                ) : (
                  <PlainTextAnswer text={item.answer} />
                )}

                <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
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
                  {item.source && !item.answer.includes('does not contain a specific answer') && (
                    <span className="rounded-md bg-[#F4F4F6] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.04em] text-[#5F6672]">
                      {item.source === 'instant' ? 'Instant' : 'AI'}
                    </span>
                  )}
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
                        key={fp.label}
                        type="button"
                        disabled={loading}
                        onClick={() => onSubmitQuestion(fp.query, { fromChip: true })}
                        className="kb-chip min-h-[36px] px-3 py-1 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E]"
                      >
                        {fp.label}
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
