/**
 * Automated API contract verification script.
 * Usage: BASE_URL=http://localhost:3000 npx tsx tests/contract.test.ts
 */
import assert from 'node:assert/strict';

const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

async function req(path: string, init: RequestInit = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function run() {
  console.log(`Testing Krikbuzz Live contract against ${BASE_URL}...`);

  // 1. Health
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'ok');

  // 2. Auth signup (role must default to 'fan')
  const email = `fan_${Date.now()}@example.com`;
  const signup = await req('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'password123', name: 'Contract Tester', role: 'admin' }),
  });
  assert.equal(signup.status, 201);
  assert.equal(signup.body.user.role, 'fan');
  const fanToken = signup.body.token as string;

  // 3. Admin login
  assert.ok(ADMIN_EMAIL && ADMIN_PASSWORD, 'Set ADMIN_EMAIL and ADMIN_PASSWORD env vars to run admin contract checks.');
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.body.user.role, 'admin');
  const adminToken = adminLogin.body.token as string;

  // 4. Matches includes demo
  const matches = await req('/api/matches');
  assert.equal(matches.status, 200);
  assert.ok(Array.isArray(matches.body.matches));
  const demo = matches.body.matches.find((m: { id: string }) => m.id === 'demo');
  assert.ok(demo, 'Expected demo match to exist');

  // 5. Simulate RBAC (401 unauth, 403 fan, 200 admin)
  const simUnauth = await req('/api/matches/demo/simulate', {
    method: 'POST',
    body: JSON.stringify({ action: 'step' }),
  });
  assert.equal(simUnauth.status, 401);

  const simFan = await req('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ action: 'step' }),
  });
  assert.equal(simFan.status, 403);

  const simAdmin = await req('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: 'step' }),
  });
  assert.equal(simAdmin.status, 200);

  // 6. Balls replay strictly ascending
  const ballsRes = await req('/api/matches/demo/balls?since=0');
  assert.equal(ballsRes.status, 200);
  const balls = ballsRes.body.balls as Array<{ seq: number }>;
  assert.ok(balls.length > 0);
  for (let i = 1; i < balls.length; i++) {
    assert.ok(balls[i].seq > balls[i - 1].seq, 'Balls must be strictly ascending by seq');
  }

  // 7. Leaderboard endpoint
  const lb = await req('/api/matches/demo/leaderboard');
  assert.equal(lb.status, 200);
  assert.ok(Array.isArray(lb.body.leaderboard));

  // 8. Chat moderation (422)
  const modRes = await req('/api/matches/demo/chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ text: 'You are an idiot loser' }),
  });
  assert.equal(modRes.status, 422);

  // 9. Chat rate limit (5 msgs / 10s -> 6th returns 429)
  let hit429 = false;
  for (let i = 0; i < 6; i++) {
    const r = await req('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: `Great shot number ${i + 1}!` }),
    });
    if (r.status === 429) hit429 = true;
  }
  assert.ok(hit429, 'Expected 429 rate limit response after exceeding 5 msgs / 10s');

  // 10. Grounded Q&A
  const askRes = await req('/api/matches/demo/ask', {
    method: 'POST',
    body: JSON.stringify({ question: 'Who is the top scorer?' }),
  });
  assert.equal(askRes.status, 200);
  assert.ok(typeof askRes.body.answer === 'string' && askRes.body.answer.length > 0);

  console.log('All Krikbuzz Live contract checks passed!');
}

run().catch((err) => {
  console.error('Contract test failed:', err);
  process.exit(1);
});
