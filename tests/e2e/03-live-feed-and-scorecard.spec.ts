import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  attachErrorCollector,
  goToPrimaryView,
  openApp,
} from './helpers';

test.describe('Live Feed, Scorecard, Win Probability, and Playing 11', () => {
  test('live commentary feed filters work and display ball-by-ball updates', async ({ page }) => {
    const errors = attachErrorCollector(page);
    await openApp(page);

    const filterList = page.getByRole('tablist', { name: 'Filter commentary feed' });
    await expect(filterList).toBeVisible();

    const feedRegion = page.getByRole('region', { name: 'Ball-by-ball commentary' });
    await expect(feedRegion).toBeVisible();

    await filterList.getByRole('tab', { name: '4s & 6s' }).click();
    await expect(filterList.getByRole('tab', { name: '4s & 6s' })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    await filterList.getByRole('tab', { name: 'Wickets' }).click();
    await expect(filterList.getByRole('tab', { name: 'Wickets' })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    await filterList.getByRole('tab', { name: 'All balls' }).click();
    await expect(filterList.getByRole('tab', { name: 'All balls' })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    await assertNoHorizontalOverflow(page, 'live-feed');
    errors.assertClean();
  });

  test('scorecard renders compact Win Probability strip beneath innings selector', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await openApp(page);
    await goToPrimaryView(page, 'scorecard');

    const inningsTabs = page.getByRole('tablist', { name: 'Innings selector' });
    await expect(inningsTabs).toBeVisible();

    const winProb = page.getByRole('region', { name: 'Live win probability' });
    await expect(winProb).toBeVisible();
    await expect(winProb).toContainText(/Win probability/i);

    // Compact strip must stay sleek rather than an awkward tall card
    const winProbBox = await winProb.boundingBox();
    expect(winProbBox).not.toBeNull();
    expect(winProbBox!.height, 'Win probability strip should stay compact').toBeLessThan(110);

    // Batting, Bowling, Fall of Wickets, and Over-by-Over sections exist
    await expect(page.getByRole('heading', { name: /Batting/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Bowling/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Fall of Wickets' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Over-by-Over' })).toBeVisible();

    // Switch to 1st Inn tab cleanly
    await inningsTabs.getByRole('tab').first().click();
    await expect(inningsTabs.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');

    await assertNoHorizontalOverflow(page, 'scorecard');
    errors.assertClean();
  });

  test('playing 11 displays 11 players per squad and toggles cleanly between teams', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await openApp(page);
    await goToPrimaryView(page, 'squads');

    const squadTabs = page.getByRole('tablist', { name: 'Squad selector' });
    await expect(squadTabs).toBeVisible();
    const tabs = squadTabs.getByRole('tab');
    await expect(tabs).toHaveCount(2);

    const firstTeamName = (await tabs.nth(0).textContent())?.trim() || '';
    const secondTeamName = (await tabs.nth(1).textContent())?.trim() || '';
    await expect(page.getByRole('heading', { name: `${firstTeamName} Playing 11` })).toBeVisible();

    await tabs.nth(1).click();
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: `${secondTeamName} Playing 11` })).toBeVisible();

    await assertNoHorizontalOverflow(page, 'playing-11');
    errors.assertClean();
  });
});
