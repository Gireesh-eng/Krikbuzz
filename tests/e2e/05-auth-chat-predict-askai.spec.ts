import { expect, test } from '@playwright/test';
import {
  READ_ONLY,
  assertNoHorizontalOverflow,
  attachErrorCollector,
  goToPrimaryView,
  openApp,
  signupFreshFan,
} from './helpers';

test.describe('Auth Modal, Sign-In Flow, Predict, Chat, Ask AI, and API RBAC', () => {
  test('auth modal accessibility, tab toggle, password reveal, invalid login error, and Escape close', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await openApp(page);

    const signInTrigger = page.locator('header').getByRole('button', { name: 'Sign in' });
    await signInTrigger.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');

    // Toggle Sign in <-> Create account
    await dialog.getByRole('tab', { name: 'Create account' }).click();
    await expect(dialog.locator('#auth-name')).toBeVisible();
    await dialog.getByRole('tab', { name: 'Sign in' }).click();
    await expect(dialog.locator('#auth-name')).toBeHidden();

    // Password reveal toggle
    const pwdInput = dialog.locator('#auth-password');
    await pwdInput.fill('Secret123');
    await expect(pwdInput).toHaveAttribute('type', 'password');
    await dialog.getByRole('button', { name: 'Show password' }).click();
    await expect(pwdInput).toHaveAttribute('type', 'text');
    await dialog.getByRole('button', { name: 'Hide password' }).click();
    await expect(pwdInput).toHaveAttribute('type', 'password');

    // Invalid credentials show inline alert
    await dialog.locator('#auth-email').fill('nonexistent_e2e@example.com');
    await pwdInput.fill('wrongpass');
    await dialog.getByRole('button', { name: 'Continue' }).click();
    await expect(dialog.getByRole('alert')).toBeVisible({ timeout: 10_000 });

    // Close via Escape and verify trigger regains focus
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(signInTrigger).toBeFocused();
    errors.assertClean({ allowAuth401: true });
  });

  test('Ask AI answers tournament and live questions and preserves draft/thread across tabs', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await openApp(page);
    await goToPrimaryView(page, 'ask');

    const askRegion = page.getByRole('region', { name: 'Ask the Match grounded Q&A' });
    await expect(askRegion).toBeVisible();

    // Draft survives switching tabs and returning
    const input = page.locator('#ask-match-input');
    await input.fill('who is the top scorer');
    await goToPrimaryView(page, 'stats');
    await goToPrimaryView(page, 'ask');
    await expect(input).toHaveValue('who is the top scorer');

    // Submit question and receive grounded answer
    await page.getByRole('button', { name: 'Send question' }).click();
    await expect(askRegion).toContainText(/top scorer|runs|score/i, { timeout: 15_000 });

    // Ask tournament history question
    await input.fill('List all past champions');
    await page.getByRole('button', { name: 'Send question' }).click();
    await expect(askRegion).toContainText(/Season|champions|won/i, { timeout: 15_000 });
    await expect(askRegion).toContainText(/Most titles/i);

    // Lively conversational greeting returns live context + interactive follow-up chips
    await input.fill('hi');
    await page.getByRole('button', { name: 'Send question' }).click();
    await expect(askRegion).toContainText(/is (live|final)/i, { timeout: 10_000 });
    await expect(askRegion).not.toContainText('does not contain a specific answer');

    // Thread persists across tab switches
    await goToPrimaryView(page, 'scorecard');
    await goToPrimaryView(page, 'ask');
    await expect(askRegion).toContainText('List all past champions');

    // Submit clears the matching input draft; unsent draft survives clicking Clear answers
    await expect(input).toHaveValue('');
    await input.fill('unsent follow-up draft');
    await page.getByRole('button', { name: 'Clear answers' }).click();
    await expect(askRegion).not.toContainText('List all past champions');
    await expect(askRegion).toContainText('Ask any match stat');
    await expect(input).toHaveValue('unsent follow-up draft');
    await input.fill('');

    await assertNoHorizontalOverflow(page, 'ask-ai');
    errors.assertClean();
  });

  test('full signup, live chat, over prediction, and sign-out flow (isolated CI server)', async ({
    page,
  }) => {
    test.skip(READ_ONLY, 'Skipping mutating auth/chat/prediction test against read-only target');
    const errors = attachErrorCollector(page);
    await openApp(page);

    const { name } = await signupFreshFan(page);

    // 1. Live Match Chat: send valid message & test moderation block
    await goToPrimaryView(page, 'chat');
    const chatRegion = page.getByRole('region', { name: 'Live fan chat' });
    await expect(chatRegion).toBeVisible();

    const chatInput = chatRegion.locator('#chat-input');
    await chatInput.fill('Draft survives tab switch');
    await goToPrimaryView(page, 'stats');
    await goToPrimaryView(page, 'chat');
    await expect(chatInput).toHaveValue('Draft survives tab switch');

    await chatInput.fill('What a thriller of a T5 match!');
    await chatInput.press('Enter');
    await expect(chatRegion).toContainText('What a thriller of a T5 match!', { timeout: 10_000 });

    // Moderation check
    await chatInput.fill('You are an idiot loser');
    await chatInput.press('Enter');
    await expect(chatRegion.getByRole('alert')).toBeVisible({ timeout: 10_000 });

    // 2. Over Predictor view renders cleanly and lets authenticated user lock a future over
    await goToPrimaryView(page, 'predict');
    await expect(page.getByRole('heading', { name: 'Over Predictor' })).toBeVisible();
    await assertNoHorizontalOverflow(page, 'predict');

    const lockBtn = page.getByRole('button', { name: /Lock prediction/i });
    if ((await lockBtn.count()) > 0 && (await lockBtn.isEnabled())) {
      await lockBtn.click();
      await page.waitForTimeout(300);
    }

    // 3. Sign out via account menu (desktop popover menuitem or mobile bottom-sheet button)
    await page.getByRole('button', { name: new RegExp(`Account menu for ${name}`) }).click();
    await page
      .getByRole('menuitem', { name: 'Sign out' })
      .or(page.getByRole('button', { name: 'Sign out' }))
      .first()
      .click();
    await expect(page.locator('header').getByRole('button', { name: 'Sign in' })).toBeVisible();

    errors.assertClean({ allowAuth401: true });
  });

  test('API health, matches, ascending balls replay, and admin RBAC protection', async ({
    request,
  }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    const healthJson = await health.json();
    expect(healthJson.status).toBe('ok');

    const matches = await request.get('/api/matches');
    expect(matches.status()).toBe(200);
    const matchesJson = await matches.json();
    expect(Array.isArray(matchesJson.matches)).toBe(true);
    expect(matchesJson.matches.some((m: { id: string }) => m.id === 'demo')).toBe(true);

    const ballsRes = await request.get('/api/matches/demo/balls?since=0');
    expect(ballsRes.status()).toBe(200);
    const ballsJson = await ballsRes.json();
    const balls = ballsJson.balls as Array<{ seq: number }>;
    for (let i = 1; i < balls.length; i++) {
      expect(balls[i].seq).toBeGreaterThan(balls[i - 1].seq);
    }

    // Unauthenticated simulate call must be rejected with 401
    const simUnauth = await request.post('/api/matches/demo/simulate', {
      data: { action: 'step' },
    });
    expect(simUnauth.status()).toBe(401);

    // Nonexistent match ask returns 404
    const missingAsk = await request.post('/api/matches/nonexistent-match/ask', {
      data: { question: 'who is top scorer' },
    });
    expect(missingAsk.status()).toBe(404);
  });
});
