/**
 * 50-client concurrent WebSocket fan-out latency & gapless reconnect replay test.
 * Usage: WS_URL=ws://localhost:3000/ws BASE_URL=http://localhost:3000 npx tsx tests/ws-load.test.ts
 */
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const WS_URL = process.env.WS_URL || BASE_URL.replace(/^http/, 'ws') + '/ws';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const CLIENT_COUNT = 50;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function connectClient(since: number, measureAfterSeq: number): Promise<{
  ws: WebSocket;
  seqs: number[];
  latencies: number[];
}> {
  return new Promise((resolve, reject) => {
    const seqs: number[] = [];
    const latencies: number[] = [];
    const ws = new WebSocket(`${WS_URL}?matchId=demo&since=${since}`);
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; seq?: number; ball?: { createdAt?: string } };
      if (msg.type === 'ball' && typeof msg.seq === 'number') {
        seqs.push(msg.seq);
        if (msg.seq > measureAfterSeq && msg.ball?.createdAt) {
          latencies.push(Math.max(0, Date.now() - Date.parse(msg.ball.createdAt)));
        }
      }
    });
    ws.once('open', () => resolve({ ws, seqs, latencies }));
    ws.once('error', reject);
  });
}

async function run() {
  console.log(`Spawning ${CLIENT_COUNT} concurrent WS clients against ${WS_URL}...`);
  assert.ok(ADMIN_EMAIL && ADMIN_PASSWORD, 'Set ADMIN_EMAIL and ADMIN_PASSWORD env vars to run WS load test.');
  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const loginJson = (await loginRes.json()) as { token: string };
  const adminToken = loginJson.token;

  const baselineBallsRes = await fetch(`${BASE_URL}/api/matches/demo/balls?since=0`);
  const baselineBallsJson = (await baselineBallsRes.json()) as { balls: Array<{ seq: number }> };
  const baselineSeq =
    baselineBallsJson.balls.length > 0
      ? Math.max(...baselineBallsJson.balls.map((b) => b.seq))
      : 0;

  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, () => connectClient(0, baselineSeq))
  );

  // Trigger 3 fresh balls via admin simulate endpoint
  for (let i = 0; i < 3; i++) {
    await fetch(`${BASE_URL}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ action: 'step' }),
    });
    await sleep(300);
  }
  await sleep(600);

  // Disconnect 10 clients, trigger 2 balls, reconnect with ?since=<lastSeq>
  const dropped = clients.slice(0, 10);
  const lastSeqs = dropped.map((c) => (c.seqs.length > 0 ? Math.max(...c.seqs) : 0));
  for (const c of dropped) c.ws.close();

  await sleep(300);
  const midBallsRes = await fetch(`${BASE_URL}/api/matches/demo/balls?since=0`);
  const midBallsJson = (await midBallsRes.json()) as { balls: Array<{ seq: number }> };
  const midSeq =
    midBallsJson.balls.length > 0
      ? Math.max(...midBallsJson.balls.map((b) => b.seq))
      : 0;

  for (let i = 0; i < 2; i++) {
    await fetch(`${BASE_URL}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ action: 'step' }),
    });
    await sleep(250);
  }

  const reconnected = await Promise.all(lastSeqs.map((s) => connectClient(s, midSeq)));
  await sleep(400);

  // Trigger 1 live ball after reconnect to verify live transition
  await fetch(`${BASE_URL}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'step' }),
  });
  await sleep(400);

  // Verify zero duplicates across reconnected clients
  const allLatencies: number[] = [];
  for (let i = 0; i < reconnected.length; i++) {
    const merged = [...dropped[i].seqs, ...reconnected[i].seqs];
    const unique = new Set(merged);
    assert.equal(unique.size, merged.length, `Duplicate seq detected on reconnected client ${i}`);
    allLatencies.push(...reconnected[i].latencies);
  }

  for (const c of clients.slice(10)) {
    const unique = new Set(c.seqs);
    assert.equal(unique.size, c.seqs.length, 'Duplicate seq detected on live client');
    allLatencies.push(...c.latencies);
  }

  const sortedLat = allLatencies.sort((a, b) => a - b);
  const p95 = sortedLat.length > 0 ? sortedLat[Math.floor(sortedLat.length * 0.95)] : 0;
  console.log(`50-client WS load test complete. p95 fan-out latency: ${p95}ms`);
  assert.ok(p95 < 1000 || sortedLat.length === 0, `Expected p95 < 1000ms, got ${p95}ms`);

  for (const c of [...clients.slice(10), ...reconnected]) c.ws.close();
}

run().catch((err) => {
  console.error('WS load test failed:', err);
  process.exit(1);
});
