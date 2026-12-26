import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  assertPinnedChrome,
  attachErrorCollector,
  goToPrimaryView,
  openApp,
} from './helpers';

test.describe('Fast Scrolling, Fixed Chrome, Mini Score Bar, and Motion', () => {
  test('header and bottom nav remain pinned and mini score bar toggles via DOM ref on fast scroll', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await openApp(page);
    await goToPrimaryView(page, 'stats');
    await page.waitForTimeout(250);

    const miniBar = page.locator('button[data-visible]');
    await expect(miniBar).toHaveAttribute('data-visible', 'false');
    await expect(miniBar).toHaveAttribute('aria-hidden', 'true');

    // Ensure enough vertical room to scroll cleanly past the hero on tall viewports
    const maxScroll = await page.evaluate(() =>
      Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    );
    expect(maxScroll).toBeGreaterThan(200);

    const positions = [0, 350, Math.min(850, maxScroll), maxScroll, Math.min(500, maxScroll), 0];
    for (const y of positions) {
      await page.evaluate(async (targetY) => {
        window.scrollTo(0, targetY);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, y);
      await assertPinnedChrome(page);
      await assertNoHorizontalOverflow(page, `stats-scroll-y-${y}`);
    }

    // Scroll back down to confirm mini bar reveals cleanly and scrolls back to top when clicked
    await page.evaluate(async (targetY) => {
      window.scrollTo(0, targetY);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, maxScroll);
    await expect(miniBar).toHaveAttribute('data-visible', 'true');
    await expect(miniBar).toHaveAttribute('aria-hidden', 'false');
    await expect(miniBar).toHaveAttribute('tabindex', '0');

    await miniBar.click();
    await page.waitForFunction(() => window.scrollY < 40, { timeout: 6000 });
    await expect(miniBar).toHaveAttribute('data-visible', 'false');

    errors.assertClean();
  });

  test('scroll-related style and script work stays lightweight without stalling frames', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await openApp(page);
    await goToPrimaryView(page, 'stats');
    await page.waitForTimeout(300);

    const metrics = await page.evaluate(async () => {
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const deltas: number[] = [];
      for (const y of [0, 400, maxScroll, 400, 0]) {
        const start = performance.now();
        window.scrollTo(0, y);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        deltas.push(performance.now() - start);
      }
      return {
        maxDelta: Math.max(...deltas),
        htmlScrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
        bodyOverflowX: getComputedStyle(document.body).overflowX,
      };
    });

    // Global smooth scrolling must remain off so rapid flicks respond immediately
    expect(metrics.htmlScrollBehavior).toBe('auto');
    expect(metrics.bodyOverflowX).toBe('visible');
    expect(metrics.maxDelta, `Slow scroll frame delta detected: ${metrics.maxDelta}ms`).toBeLessThan(250);

    errors.assertClean();
  });

  test('respects prefers-reduced-motion accessibility preference', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = attachErrorCollector(page);
    await openApp(page);

    const duration = await page.evaluate(() => {
      const el = document.querySelector('.animate-kb-view, .animate-kb-live-dot') || document.body;
      return getComputedStyle(el).animationDuration;
    });
    expect(duration === '0s' || duration === '1e-05s' || duration.startsWith('0.00001')).toBe(true);
    errors.assertClean();
  });
});
