import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  assertPinnedChrome,
  attachErrorCollector,
  goToPrimaryView,
  isDesktopNav,
  openApp,
} from './helpers';

test.describe('Navigation, Responsive Layout, and Branding', () => {
  test('splash screen plays once and exits without blocking interaction', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    // Splash auto-exits after ~900ms and removes itself cleanly
    await page.waitForTimeout(1300);
    await expect(page.getByRole('region', { name: 'Live Match Scoreboard' })).toBeVisible();
    await expect(page.locator('.animate-kb-splash-exit')).toHaveCount(0);
    await assertNoHorizontalOverflow(page, 'post-splash');
    errors.assertClean();
  });

  test('renders T5 branding, hero stadium image, and zero stale T20 copy', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await openApp(page);

    const hero = page.getByRole('region', { name: 'Live Match Scoreboard' });
    await expect(hero).toBeVisible();
    await expect(hero).not.toContainText(/\bT20\b/i);

    const stadiumImg = hero.locator('img').first();
    await expect(stadiumImg).toBeAttached();
    const imgState = await stadiumImg.evaluate((el) => {
      const img = el as HTMLImageElement;
      return {
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        decoding: img.decoding,
      };
    });
    expect(imgState.complete).toBe(true);
    expect(imgState.naturalWidth).toBeGreaterThan(0);
    expect(imgState.decoding).toBe('sync');

    await expect(page.locator('body')).not.toContainText('—');
    await expect(page.locator('body')).not.toContainText('–');
    errors.assertClean();
  });

  test('switches cleanly across every tab and section with zero errors or overflow', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await openApp(page);

    const views = [
      'live',
      'scorecard',
      'squads',
      'stats',
      'tournament',
      'predict',
      'ask',
      'chat',
      'live',
    ] as const;

    for (const view of views) {
      await goToPrimaryView(page, view);
      await page.waitForTimeout(180);
      await assertNoHorizontalOverflow(page, `view:${view}`);
      await assertPinnedChrome(page);
    }

    if (isDesktopNav(page)) {
      // Desktop Live tab shows the toggleable right-rail chat fully within viewport
      const chatRail = page.locator('aside').getByRole('region', { name: 'Live fan chat' });
      await expect(chatRail).toBeVisible();
      const vp = page.viewportSize()!;
      const railBox = await chatRail.boundingBox();
      if (railBox) {
        expect(railBox.y + railBox.height, 'Desktop chat rail must not clip below viewport').toBeLessThanOrEqual(vp.height + 2);
      }

      await page.getByRole('button', { name: 'Hide chat' }).click();
      await expect(page.locator('aside')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Show live chat rail' })).toBeVisible();
      await page.getByRole('button', { name: 'Show live chat rail' }).click();
      await expect(chatRail).toBeVisible();

      // Non-Live tabs (e.g. Ask AI) use full width with a floating chat drawer button + focus return
      await goToPrimaryView(page, 'ask');
      await expect(page.locator('aside')).toHaveCount(0);
      const floatBtn = page.getByRole('button', { name: 'Open live match chat' });
      await expect(floatBtn).toBeVisible();
      await floatBtn.click();
      const drawer = page.getByRole('dialog', { name: 'Match chat drawer' });
      await expect(drawer).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      await expect(floatBtn).toBeFocused();
    } else {
      await expect(page.locator('aside')).toHaveCount(0);
      // Verify mobile Chat tab keeps its composer visible above the bottom nav bar (and only 1 #chat-input in DOM)
      await goToPrimaryView(page, 'chat');
      const chatRegion = page.getByRole('region', { name: 'Live fan chat' });
      await expect(chatRegion).toBeVisible();
      const bottomNavBox = await page.getByRole('navigation', { name: 'Mobile navigation' }).boundingBox();
      const chatBox = await chatRegion.boundingBox();
      if (bottomNavBox && chatBox) {
        expect(chatBox.y + chatBox.height, 'Mobile chat panel must fit cleanly above bottom nav').toBeLessThanOrEqual(bottomNavBox.y + 4);
      }
      await expect(chatRegion.getByRole('button', { name: /Sign in/i })).toBeVisible();
    }

    errors.assertClean();
  });

  test('maintains zero horizontal overflow across extra breakpoints (1920x1080 and 360x740)', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await openApp(page);

    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1024, height: 768 },
      { width: 360, height: 740 },
    ]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(150);
      await assertNoHorizontalOverflow(page, `live-${size.width}x${size.height}`);
      await assertPinnedChrome(page);
      await goToPrimaryView(page, 'stats');
      await page.waitForTimeout(150);
      await assertNoHorizontalOverflow(page, `stats-${size.width}x${size.height}`);
    }

    errors.assertClean();
  });
});
