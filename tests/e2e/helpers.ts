import { expect, type Page } from '@playwright/test';

export const READ_ONLY = process.env.PLAYWRIGHT_READ_ONLY === '1';

export interface ErrorCollector {
  consoleErrors: string[];
  pageErrors: string[];
  unexpectedResponses: string[];
  assertClean: (opts?: { allowAuth401?: boolean }) => void;
}

export function attachErrorCollector(page: Page): ErrorCollector {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const unexpectedResponses: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (/WebSocket|vite:hmr|favicon/i.test(text)) return;
      consoleErrors.push(text);
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('response', (res) => {
    const status = res.status();
    if (status >= 400) {
      const url = res.url();
      // Ignore intentional auth/moderation/contract rejections handled by specific tests
      if (url.includes('/api/auth/login') && status === 401) return;
      if (url.includes('/api/matches/demo/chat') && (status === 422 || status === 429)) return;
      if (url.includes('/api/matches/demo/simulate') && (status === 401 || status === 403)) return;
      unexpectedResponses.push(`${status} ${url}`);
    }
  });

  return {
    consoleErrors,
    pageErrors,
    unexpectedResponses,
    assertClean(opts) {
      expect(pageErrors, `Uncaught page errors:\n${pageErrors.join('\n')}`).toEqual([]);
      const filteredConsole = opts?.allowAuth401
        ? consoleErrors.filter((c) => !c.includes('401') && !c.includes('422'))
        : consoleErrors;
      expect(filteredConsole, `Console errors:\n${filteredConsole.join('\n')}`).toEqual([]);
      expect(
        unexpectedResponses,
        `Unexpected HTTP >=400 responses:\n${unexpectedResponses.join('\n')}`
      ).toEqual([]);
    },
  };
}

export function isDesktopNav(page: Page): boolean {
  const vp = page.viewportSize();
  return Boolean(vp && vp.width >= 1024);
}

export async function openApp(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem('krikbuzz_splash_seen_v1', '1');
    } catch {
      // Ignore storage errors
    }
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('region', { name: 'Live Match Scoreboard' })).toBeVisible();
  // Wait for first live hydration (status badge changes from SYNC to LIVE/BREAK/FINAL or score appears)
  await expect(page.getByText(/vs/i).first()).toBeVisible({ timeout: 15_000 });
}

export async function goToPrimaryView(
  page: Page,
  view: 'live' | 'scorecard' | 'stats' | 'tournament' | 'squads' | 'predict' | 'chat' | 'ask'
): Promise<void> {
  if (isDesktopNav(page)) {
    const primaryNav = page.getByRole('navigation', { name: 'Primary navigation' });
    if (view === 'live' || view === 'chat') {
      await primaryNav.getByRole('button', { name: 'Live' }).click();
      return;
    }
    if (view === 'scorecard') {
      await primaryNav.getByRole('button', { name: 'Scorecard' }).click();
      return;
    }
    if (view === 'squads') {
      await primaryNav.getByRole('button', { name: 'Scorecard' }).click();
      await page.getByRole('tab', { name: 'Playing 11' }).click();
      return;
    }
    if (view === 'stats') {
      await primaryNav.getByRole('button', { name: 'Stats' }).click();
      return;
    }
    if (view === 'tournament') {
      await primaryNav.getByRole('button', { name: 'Tournament' }).click();
      return;
    }
    if (view === 'predict') {
      await primaryNav.getByRole('button', { name: 'Predict' }).click();
      return;
    }
    if (view === 'ask') {
      await primaryNav.getByRole('button', { name: 'Ask AI' }).click();
      return;
    }
  } else {
    const mobileNav = page.getByRole('navigation', { name: 'Mobile navigation' });
    if (view === 'live') {
      await mobileNav.getByRole('button', { name: 'Live' }).click();
      return;
    }
    if (view === 'scorecard') {
      await mobileNav.getByRole('button', { name: 'Score' }).click();
      await page.getByRole('tab', { name: 'Scorecard', exact: true }).click();
      return;
    }
    if (view === 'squads') {
      await mobileNav.getByRole('button', { name: 'Score' }).click();
      await page.getByRole('tab', { name: 'Playing 11', exact: true }).click();
      return;
    }
    if (view === 'stats') {
      await mobileNav.getByRole('button', { name: 'Score' }).click();
      await page.getByRole('tab', { name: 'Stats', exact: true }).click();
      return;
    }
    if (view === 'tournament') {
      await mobileNav.getByRole('button', { name: 'Score' }).click();
      await page.getByRole('tab', { name: 'Tournament', exact: true }).click();
      return;
    }
    if (view === 'predict') {
      await mobileNav.getByRole('button', { name: 'Predict' }).click();
      return;
    }
    if (view === 'chat') {
      await mobileNav.getByRole('button', { name: 'Chat' }).click();
      return;
    }
    if (view === 'ask') {
      await mobileNav.getByRole('button', { name: 'Ask AI' }).click();
      return;
    }
  }
}

export async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow on ${label}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

export async function assertPinnedChrome(page: Page): Promise<void> {
  const info = await page.evaluate(() => {
    const header = document.querySelector('header');
    const bottomNav = document.querySelector('nav[aria-label="Mobile navigation"]');
    return {
      headerTop: header ? Math.round(header.getBoundingClientRect().top) : null,
      headerHeight: header ? Math.round(header.getBoundingClientRect().height) : 0,
      bottomBottom:
        bottomNav && getComputedStyle(bottomNav).display !== 'none'
          ? Math.round(bottomNav.getBoundingClientRect().bottom)
          : null,
      bottomHeight:
        bottomNav && getComputedStyle(bottomNav).display !== 'none'
          ? Math.round(bottomNav.getBoundingClientRect().height)
          : 0,
      innerHeight: window.innerHeight,
    };
  });
  expect(info.headerTop, 'Fixed header must remain pinned at top=0').toBe(0);
  if (info.bottomBottom !== null) {
    expect(info.bottomBottom, 'Mobile bottom nav must stay pinned to bottom').toBe(
      info.innerHeight
    );
    const stickyPct = ((info.headerHeight + info.bottomHeight) / info.innerHeight) * 100;
    expect(stickyPct, `Mobile sticky chrome ${stickyPct.toFixed(1)}% exceeds 16%`).toBeLessThanOrEqual(16);
  }
}

export async function signupFreshFan(page: Page): Promise<{ email: string; name: string }> {
  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const email = `e2e_${unique}@example.com`;
  const name = 'E2E Fan';
  await page.locator('header').getByRole('button', { name: 'Sign in' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('tab', { name: 'Create account' }).click();
  await dialog.locator('#auth-name').fill(name);
  await dialog.locator('#auth-email').fill(email);
  await dialog.locator('#auth-password').fill('TestPass123!');
  await dialog.getByRole('button', { name: 'Create account' }).click();
  await expect(dialog).toBeHidden({ timeout: 12_000 });
  await expect(page.getByRole('button', { name: new RegExp(`Account menu for ${name}`) })).toBeVisible();
  return { email, name };
}
