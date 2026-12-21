import type { ChatMessage } from './types';

const MAX_CHAT_HISTORY = 120;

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
  const alreadyHasServer = messages.some((m) => m.id === serverMessage.id);
  if (alreadyHasServer) {
    return messages.filter((m) => m.id !== tempId);
  }
  const hasTemp = messages.some((m) => m.id === tempId);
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
  if (messages.some((m) => m.id === incoming.id)) return messages;
  const matchIdx = messages.findIndex(
    (m) =>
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
  return messages.filter((m) => m.id !== tempId);
}
