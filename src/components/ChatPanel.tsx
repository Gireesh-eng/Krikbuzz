import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ChatCircleText,
  PaperPlaneTilt,
  SignIn,
  X,
} from '@phosphor-icons/react';
import { api, ApiError } from '../lib/api';
import type { ChatMessage, PublicUser } from '../shared/types';

interface ChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  user: PublicUser | null;
  token: string | null;
  onRequireAuth: () => void;
  onOptimisticMessage: (msg: ChatMessage) => void;
  onMessageConfirmed: (tempId: number, serverMsg: ChatMessage) => void;
  onMessageFailed: (tempId: number) => void;
  draft?: string;
  onDraftChange?: React.Dispatch<React.SetStateAction<string>>;
  compact?: boolean;
  drawer?: boolean;
  matchSummary?: string | null;
  onClose?: () => void;
  closeLabel?: string;
}

const QUICK_REACTIONS = [
  { label: 'Boundary!', text: 'What a shot!' },
  { label: 'Wicket!', text: 'Huge wicket right there!' },
  { label: 'Big over', text: 'Momentum swinging fast this over.' },
  { label: 'Tight ball', text: 'Super bowling, great line.' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'F';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getAvatarTint(userId: string): string {
  const palette = [
    'bg-[#0B1F17] text-[#74E0A8]',
    'bg-[#1E293B] text-[#E2E8F0]',
    'bg-[#4A2F1D] text-[#FDE68A]',
    'bg-[#1E3A5F] text-[#BFDBFE]',
    'bg-[#521C27] text-[#FECDD3]',
  ];
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

export function ChatPanel({
  matchId,
  messages,
  user,
  token,
  onRequireAuth,
  onOptimisticMessage,
  onMessageConfirmed,
  onMessageFailed,
  draft,
  onDraftChange,
  compact = false,
  drawer = false,
  matchSummary = null,
  onClose,
  closeLabel = 'Hide chat',
}: ChatPanelProps) {
  const [localText, setLocalText] = useState('');
  const text = draft !== undefined ? draft : localText;
  const setText: React.Dispatch<React.SetStateAction<string>> = onDraftChange ?? setLocalText;
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const tempIdSeqRef = useRef(0);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const lastMsgIdRef = useRef<number | null>(
    messages.length > 0 ? messages[messages.length - 1].id : null
  );
  const sessionTokenRef = useRef<string | null>(token);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distance < 72;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) setUnreadCount(0);
  }

  function jumpToLatest() {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setUnreadCount(0);
    isNearBottomRef.current = true;
  }

  // Always start scrolled to the latest message when opening the drawer or switching to Chat tab
  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  // Track new arrivals by message ID (works even after MAX_CHAT_HISTORY=120 cap)
  useEffect(() => {
    const latest = messages.length > 0 ? messages[messages.length - 1] : null;
    if (!latest || latest.id === lastMsgIdRef.current) return;
    const prevId = lastMsgIdRef.current;
    lastMsgIdRef.current = latest.id;

    let newCount = 1;
    if (prevId !== null) {
      const prevIdx = messages.findIndex((m) => m.id === prevId);
      if (prevIdx !== -1) {
        newCount = Math.max(1, messages.length - 1 - prevIdx);
      }
    }

    const sentByMe = user?.id && latest.userId === user.id;
    if (isNearBottomRef.current || sentByMe) {
      requestAnimationFrame(() => {
        const el = scrollRef.current;
        if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      });
      setUnreadCount(0);
    } else {
      setUnreadCount((prev) => prev + newCount);
    }
  }, [messages, user?.id]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  useEffect(() => {
    sessionTokenRef.current = token;
    setError(null);
    setCooldown(0);
  }, [token, user?.id]);

  const fanMessageCount = useMemo(
    () => messages.filter((m) => m.kind !== 'system').length,
    [messages]
  );

  const groupedMessages = useMemo(() => {
    return messages.map((msg, idx) => {
      if (msg.kind === 'system') {
        return { msg, groupedWithPrev: false };
      }
      const prev = messages[idx - 1];
      let groupedWithPrev = false;
      if (prev && prev.kind !== 'system' && prev.userId === msg.userId) {
        const dt = Math.abs(new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime());
        groupedWithPrev = Number.isFinite(dt) && dt < 3 * 60 * 1000;
      }
      return { msg, groupedWithPrev };
    });
  }, [messages]);

  async function sendText(raw: string, fromChip = false) {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    const trimmed = raw.trim();
    if (!trimmed || cooldown > 0) return;

    // 0ms optimistic render: show message instantly and clear composer right away
    tempIdSeqRef.current += 1;
    const tempId = -(Date.now() * 100 + (tempIdSeqRef.current % 100));
    const optimisticMsg: ChatMessage = {
      id: tempId,
      matchId,
      userId: user.id,
      userName: user.name,
      text: trimmed,
      createdAt: new Date().toISOString(),
    };

    setError(null);
    if (!fromChip) {
      setText('');
    }
    onOptimisticMessage(optimisticMsg);

    const senderToken = token;
    try {
      const res = await api.sendChat(matchId, trimmed, token);
      onMessageConfirmed(tempId, res.message);
    } catch (err) {
      onMessageFailed(tempId);
      // Guard by session token so logout + quick re-login as same user never leaks old error/draft
      if (sessionTokenRef.current !== senderToken) return;
      if (!fromChip) {
        setText((current) => current || trimmed);
      }
      if (err instanceof ApiError) {
        if (err.status === 429) {
          const secs = err.retryAfterSeconds ?? 5;
          setCooldown(secs);
          setError(`Slow mode active, wait ${secs}s`);
        } else if (err.status === 422) {
          setError(err.message || 'Message paused by moderation. Keep chat respectful.');
        } else {
          setError(err.message);
        }
      } else {
        setError('Could not send message.');
      }
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    sendText(text, false);
  }

  function formatTime(iso: string): string {
    try {
      return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  return (
    <section
      aria-label="Live fan chat"
      className={`flex flex-col overflow-hidden ${
        drawer
          ? 'h-full bg-white'
          : compact
          ? 'kb-sheet animate-kb-view h-[calc(100dvh-56px-48px-58px-env(safe-area-inset-bottom)-56px)] min-h-[280px]'
          : 'kb-sheet h-[420px] lg:h-[calc(100dvh-22.5rem)] lg:min-h-[290px] lg:max-h-[540px]'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-black/10 px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EFF8F3] text-[#0D5C3E]">
            <ChatCircleText size={16} weight="fill" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate font-display text-sm font-extrabold leading-tight tracking-[-0.015em] text-[#1C1C1C]">
              Match Chat
            </h2>
            <p className="flex items-center gap-1 text-[10px] font-semibold text-[#5F6672]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#0D5C3E] animate-kb-live-dot" aria-hidden="true" />
              Live room
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {fanMessageCount > 0 && (
            <span className="rounded-full bg-[#F4F4F6] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#4A515D]">
              {fanMessageCount}
            </span>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              title={closeLabel}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5F6672] transition-colors hover:bg-[#F4F4F6] hover:text-[#1A1D21] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D5C3E]"
            >
              <X size={16} weight="bold" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Pinned mini score context strip in slide-over drawer */}
      {drawer && matchSummary && (
        <div className="flex items-center justify-between gap-2 border-b border-black/10 bg-[#0B1F17] px-4 py-2 text-[11px] text-white">
          <span className="inline-flex items-center gap-1.5 truncate font-mono font-bold tabular-nums text-[#74E0A8]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#E23744] animate-kb-live-dot" aria-hidden="true" />
            {matchSummary}
          </span>
        </div>
      )}

      {/* Message stream */}
      <div className="relative min-h-0 flex-1 bg-white">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          className="h-full overflow-y-auto px-3.5 py-3"
        >
          {groupedMessages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-5 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F4F4F6] text-[#5F6672]">
                <ChatCircleText size={24} weight="duotone" />
              </div>
              <p className="mt-3 text-sm font-bold text-[#1C1C1C]">Start the banter</p>
              <p className="mt-1 max-w-[210px] text-xs leading-relaxed text-[#696969]">
                React to wickets, boundaries, and overs live with other fans.
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {groupedMessages.map(({ msg, groupedWithPrev }) => {
                if (msg.kind === 'system') {
                  return (
                    <div
                      key={msg.id}
                      role="separator"
                      aria-label={msg.text}
                      className="my-3 flex items-center gap-2.5 px-1"
                    >
                      <span className="h-px flex-1 bg-black/10" aria-hidden="true" />
                      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold text-[#0D5C3E]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#0D5C3E]" aria-hidden="true" />
                        {msg.text}
                      </span>
                      <span className="h-px flex-1 bg-black/10" aria-hidden="true" />
                    </div>
                  );
                }
                const isMine = user?.id === msg.userId;
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2.5 rounded-xl px-2 py-1 transition-colors ${
                      groupedWithPrev ? 'mt-0' : 'mt-2.5 first:mt-0'
                    } ${isMine ? 'bg-[#EFF8F3]' : 'hover:bg-[#F8F8FA]'}`}
                  >
                    <div className="w-7 shrink-0 pt-0.5">
                      {!groupedWithPrev && (
                        <span
                          aria-hidden="true"
                          className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                            isMine ? 'bg-[#0D5C3E] text-white' : getAvatarTint(msg.userId)
                          }`}
                        >
                          {getInitials(msg.userName)}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 py-0.5">
                      {!groupedWithPrev && (
                        <div className="flex items-baseline gap-2">
                          <span
                            className={`truncate text-xs font-bold ${
                              isMine ? 'text-[#0D5C3E]' : 'text-[#1C1C1C]'
                            }`}
                          >
                            {msg.userName}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] tabular-nums text-[#5F6672]">
                            {formatTime(msg.createdAt)}
                          </span>
                        </div>
                      )}
                      <p
                        className={`text-[13px] leading-[1.45] break-words transition-opacity ${
                          msg.id < 0 ? 'text-[#4B5563] opacity-75' : 'text-[#2A2D32]'
                        }`}
                      >
                        {msg.text}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Floating Jump-to-Latest pill */}
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={jumpToLatest}
            className="animate-kb-dialog absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#1C1C1C] px-3.5 py-1.5 text-[11px] font-bold text-white shadow-lg transition-transform active:scale-95"
          >
            <ArrowDown size={12} weight="bold" />
            {unreadCount} new
          </button>
        )}
      </div>

      {/* Composer + Quick Reaction Chips (shown to guests too for one-tap sign-in engagement) */}
      <div className="border-t border-black/10 bg-[#FAFAFC] px-3 py-2.5">
        <div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {QUICK_REACTIONS.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={user !== null && cooldown > 0}
              onClick={() => sendText(item.text, true)}
              className="kb-chip min-h-[34px] px-3 py-1 text-[11px] font-semibold"
            >
              {item.label}
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="mb-2 rounded-xl border border-[#FBCFD3] bg-[#FFF1F2] px-3 py-1.5 text-[11px] font-medium text-[#B91C1C]"
          >
            {error}
          </div>
        )}

        {user ? (
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Write a fan chat message
            </label>
            <div className="relative min-w-0 flex-1">
              <input
                id="chat-input"
                type="text"
                maxLength={300}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={cooldown > 0 ? `Slow mode (${cooldown}s)` : 'Say something...'}
                disabled={cooldown > 0}
                className="kb-field min-h-[40px] rounded-full bg-white py-1.5 pl-4 pr-11 text-[13px]"
              />
              {text.length >= 220 && (
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[10px] tabular-nums text-[#5F6672]">
                  {300 - text.length}
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={cooldown > 0 || !text.trim()}
              aria-label="Send message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0D5C3E] text-white transition-[background-color,transform] hover:bg-[#14734D] active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A1D21]"
            >
              <PaperPlaneTilt size={16} weight="fill" />
            </button>
          </form>
        ) : (
          <div className="flex items-center justify-between gap-3 py-0.5">
            <span className="text-xs font-medium text-[#5E636E]">Sign in to join live chat</span>
            <button
              type="button"
              onClick={onRequireAuth}
              className="kb-btn-turf min-h-[36px] rounded-full px-4 text-xs"
            >
              <SignIn size={14} weight="bold" />
              Sign in
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
