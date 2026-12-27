import type { ChatMessage } from './types';

const MAX_CHAT_HISTORY = 120;
let systemDividerSeq = 0;

/**
 * Append a local optimistic message so chat updates in 0ms on tap/submit.
 */
export function appendOptimisticMessage(
  messages: ChatMessage[],
  optimistic: ChatMessage
): ChatMessage[] {
  if (messages.some((m) => m.id === optimistic.id)) return messages;
  return [...messages, optimistic].slice(-MAX_CHAT_HISTORY);
}

/**
 * Replace an optimistic message with the authoritative server record without duplicating
 * if the WebSocket broadcast beat the HTTP response.
 */
export function confirmOptimisticMessage(
  messages: ChatMessage[],
  tempId: number,
  serverMessage: ChatMessage
): ChatMessage[] {
  const alreadyHasServer = messages.some((m) => m.kind !== 'system' && m.id === serverMessage.id);
  if (alreadyHasServer) {
    return messages.filter((m) => m.id !== tempId);
  }
  const hasTemp = messages.some((m) => m.kind !== 'system' && m.id === tempId);
  if (hasTemp) {
    return messages.map((m) => (m.id === tempId ? serverMessage : m));
  }
  return [...messages, serverMessage].slice(-MAX_CHAT_HISTORY);
}

/**
 * Merge a WebSocket-broadcast chat message, reconciling in-place with a matching
 * optimistic message from the same user if the WS echo arrives before HTTP 201.
 */
export function mergeIncomingChatMessage(
  messages: ChatMessage[],
  incoming: ChatMessage
): ChatMessage[] {
  if (messages.some((m) => m.kind !== 'system' && m.id === incoming.id)) return messages;
  const matchIdx = messages.findIndex(
    (m) =>
      m.kind !== 'system' &&
      m.id < 0 &&
      m.userId === incoming.userId &&
      m.text.trim() === incoming.text.trim()
  );
  if (matchIdx !== -1) {
    const next = [...messages];
    next[matchIdx] = incoming;
    return next;
  }
  return [...messages, incoming].slice(-MAX_CHAT_HISTORY);
}

/**
 * Roll back an optimistic message if the server rejected it or the request failed.
 */
export function removeOptimisticMessage(
  messages: ChatMessage[],
  tempId: number
): ChatMessage[] {
  return messages.filter((m) => m.kind === 'system' || m.id !== tempId);
}

/**
 * Append a non-destructive inline match-transition divider instead of wiping chat history.
 * Skips insertion if chat is empty (nothing to separate) or if the latest item is already
 * an identical transition divider.
 */
export function appendMatchTransitionDivider(
  messages: ChatMessage[],
  matchId: string,
  label: string,
  createdAt = new Date().toISOString()
): ChatMessage[] {
  const cleanLabel = label.trim();
  if (!cleanLabel) return messages;
  const hasRealMessage = messages.some((m) => m.kind !== 'system');
  if (!hasRealMessage) return messages;

  // Replace any trailing system divider so quiet rooms never accumulate stacked "New match live" lines
  const last = messages[messages.length - 1];
  if (last && last.kind === 'system' && last.text === cleanLabel) {
    return messages;
  }

  systemDividerSeq += 1;
  const divider: ChatMessage = {
    id: -(9_000_000_000_000 + (Date.now() % 1_000_000_000) * 100 + (systemDividerSeq % 100)),
    matchId,
    userId: 'system',
    userName: 'Match update',
    text: cleanLabel,
    createdAt,
    kind: 'system',
  };

  if (last && last.kind === 'system') {
    const withoutTrailingDividers = [...messages];
    while (
      withoutTrailingDividers.length > 0 &&
      withoutTrailingDividers[withoutTrailingDividers.length - 1].kind === 'system'
    ) {
      withoutTrailingDividers.pop();
    }
    return [...withoutTrailingDividers, divider].slice(-MAX_CHAT_HISTORY);
  }
  return [...messages, divider].slice(-MAX_CHAT_HISTORY);
}

/**
 * Merge server-hydrated chat history while preserving inline match-transition dividers
 * and any in-flight optimistic messages so a background match_reset never blanks the room.
 */
export function mergeHydratedChatMessages(
  current: ChatMessage[],
  incoming: ChatMessage[]
): ChatMessage[] {
  if (current.length === 0) return incoming.slice(-MAX_CHAT_HISTORY);

  const serverById = new Map<number, ChatMessage>();
  for (const msg of incoming) {
    serverById.set(msg.id, msg);
  }

  const preservedLocal = current.filter((m) => {
    if (m.kind === 'system') return true;
    if (m.id < 0) return true;
    return !serverById.has(m.id);
  });

  const combined = [...incoming, ...preservedLocal];
  // Deduplicate exact IDs just in case
  const seenIds = new Set<number>();
  const unique: Array<{ msg: ChatMessage; order: number }> = [];
  combined.forEach((msg, idx) => {
    if (seenIds.has(msg.id)) return;
    seenIds.add(msg.id);
    unique.push({ msg, order: idx });
  });

  unique.sort((a, b) => {
    const ta = Date.parse(a.msg.createdAt);
    const tb = Date.parse(b.msg.createdAt);
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
      return ta - tb;
    }
    return a.order - b.order;
  });

  // Collapse consecutive system dividers and strip any orphaned leading divider after slicing
  const collapsed: ChatMessage[] = [];
  for (const { msg } of unique) {
    const prev = collapsed[collapsed.length - 1];
    if (msg.kind === 'system' && prev && prev.kind === 'system') {
      collapsed[collapsed.length - 1] = msg;
    } else {
      collapsed.push(msg);
    }
  }
  const sliced = collapsed.slice(-MAX_CHAT_HISTORY);
  while (sliced.length > 0 && sliced[0].kind === 'system') {
    sliced.shift();
  }
  return sliced;
}
