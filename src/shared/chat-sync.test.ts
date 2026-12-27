import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatMessage } from './types';
import {
  appendMatchTransitionDivider,
  appendOptimisticMessage,
  confirmOptimisticMessage,
  mergeHydratedChatMessages,
  mergeIncomingChatMessage,
  removeOptimisticMessage,
} from './chat-sync';

const baseMsg: ChatMessage = {
  id: 10,
  matchId: 'demo',
  userId: 'u-1',
  userName: 'Gireesh',
  text: 'What a shot!',
  createdAt: '2026-12-21T10:00:00.000Z',
};

test('HTTP confirms before WS echo: replaces temp ID and WS echo deduplicates', () => {
  const optimistic: ChatMessage = { ...baseMsg, id: -101 };
  const s1 = appendOptimisticMessage([], optimistic);
  assert.equal(s1.length, 1);
  assert.equal(s1[0].id, -101);

  const s2 = confirmOptimisticMessage(s1, -101, baseMsg);
  assert.equal(s2.length, 1);
  assert.equal(s2[0].id, 10);

  const s3 = mergeIncomingChatMessage(s2, baseMsg);
  assert.equal(s3.length, 1);
  assert.equal(s3[0].id, 10);
});

test('WS echo arrives before HTTP 201: reconciles in place with zero duplicate', () => {
  const optimistic: ChatMessage = { ...baseMsg, id: -202 };
  const s1 = appendOptimisticMessage([], optimistic);

  const s2 = mergeIncomingChatMessage(s1, baseMsg);
  assert.equal(s2.length, 1);
  assert.equal(s2[0].id, 10);

  const s3 = confirmOptimisticMessage(s2, -202, baseMsg);
  assert.equal(s3.length, 1);
  assert.equal(s3[0].id, 10);
});

test('rejected message rolls back cleanly', () => {
  const optimistic: ChatMessage = { ...baseMsg, id: -303, text: 'bad msg' };
  const s1 = appendOptimisticMessage([baseMsg], optimistic);
  assert.equal(s1.length, 2);

  const s2 = removeOptimisticMessage(s1, -303);
  assert.equal(s2.length, 1);
  assert.equal(s2[0].id, 10);
});

test('two identical quick reactions stay separate when sent back-to-back', () => {
  const o1: ChatMessage = { ...baseMsg, id: -1 };
  const o2: ChatMessage = { ...baseMsg, id: -2 };
  const s1 = appendOptimisticMessage(appendOptimisticMessage([], o1), o2);
  assert.equal(s1.length, 2);

  const server1: ChatMessage = { ...baseMsg, id: 101 };
  const server2: ChatMessage = { ...baseMsg, id: 102 };
  const s2 = mergeIncomingChatMessage(s1, server1);
  const s3 = mergeIncomingChatMessage(s2, server2);
  assert.equal(s3.length, 2);
  assert.deepEqual(
    s3.map((m) => m.id),
    [101, 102]
  );
});

test('match transition divider preserves chat history and skips empty or duplicate transitions', () => {
  assert.deepEqual(
    appendMatchTransitionDivider([], 'demo', 'New match live: Australia vs Pakistan'),
    []
  );

  const withDivider = appendMatchTransitionDivider(
    [baseMsg],
    'demo',
    'New match live: Australia vs Pakistan',
    '2026-12-21T10:05:00.000Z'
  );
  assert.equal(withDivider.length, 2);
  assert.equal(withDivider[0].id, 10);
  assert.equal(withDivider[1].kind, 'system');
  assert.equal(withDivider[1].text, 'New match live: Australia vs Pakistan');

  // Repeating identical divider does not spam chat
  const deduped = appendMatchTransitionDivider(
    withDivider,
    'demo',
    'New match live: Australia vs Pakistan',
    '2026-12-21T10:05:05.000Z'
  );
  assert.equal(deduped.length, 2);

  // Rotating through multiple matches with no fan messages replaces the trailing divider instead of stacking
  const replaced = appendMatchTransitionDivider(
    deduped,
    'demo',
    'New match live: Final: England vs India',
    '2026-12-21T10:12:00.000Z'
  );
  assert.equal(replaced.length, 2);
  assert.equal(replaced.filter((m) => m.kind === 'system').length, 1);
  assert.equal(replaced[1].text, 'New match live: Final: England vs India');
});

test('mergeHydratedChatMessages keeps system dividers and pending optimistic messages in order', () => {
  const afterDivider = appendMatchTransitionDivider(
    [baseMsg],
    'demo',
    'New match live: Australia vs Pakistan',
    '2026-12-21T10:05:00.000Z'
  );
  const optimistic: ChatMessage = {
    ...baseMsg,
    id: -555,
    text: 'New match hype!',
    createdAt: '2026-12-21T10:06:00.000Z',
  };
  const current = appendOptimisticMessage(afterDivider, optimistic);
  const serverHistory: ChatMessage[] = [
    baseMsg,
    {
      ...baseMsg,
      id: 11,
      userId: 'u-2',
      userName: 'Aarav',
      text: 'Great last match!',
      createdAt: '2026-12-21T10:04:00.000Z',
    },
  ];

  const merged = mergeHydratedChatMessages(current, serverHistory);
  assert.equal(merged.length, 4);
  assert.deepEqual(
    merged.map((m) => m.kind === 'system' ? 'DIVIDER' : m.id),
    [10, 11, 'DIVIDER', -555]
  );

  // Incoming WS messages never accidentally overwrite a system divider
  const incomingAfterReset: ChatMessage = {
    ...baseMsg,
    id: 12,
    userId: 'system',
    text: 'New match live: Australia vs Pakistan',
    createdAt: '2026-12-21T10:06:30.000Z',
  };
  const afterWs = mergeIncomingChatMessage(merged, incomingAfterReset);
  assert.equal(afterWs.length, 5);
  assert.equal(afterWs.filter((m) => m.kind === 'system').length, 1);
});

test('mergeHydratedChatMessages collapses consecutive system dividers and strips leading divider', () => {
  const leadingDivider: ChatMessage = {
    ...baseMsg,
    id: -900,
    userId: 'system',
    userName: 'Match Update',
    text: 'New match live: Old Match',
    createdAt: '2026-12-21T09:59:00.000Z',
    kind: 'system',
  };
  const d1: ChatMessage = {
    ...leadingDivider,
    id: -800,
    text: 'New match live: Match 2',
    createdAt: '2026-12-21T10:05:00.000Z',
  };
  const d2: ChatMessage = {
    ...leadingDivider,
    id: -700,
    text: 'New match live: Match 3',
    createdAt: '2026-12-21T10:10:00.000Z',
  };
  const merged = mergeHydratedChatMessages([leadingDivider, baseMsg, d1, d2], [baseMsg]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 10);
  assert.equal(merged[1].kind, 'system');
  assert.equal(merged[1].text, 'New match live: Match 3');
});
