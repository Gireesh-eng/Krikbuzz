import test from 'node:test';
import assert from 'node:assert/strict';
import type { ChatMessage } from './types';
import {
  appendOptimisticMessage,
  confirmOptimisticMessage,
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
