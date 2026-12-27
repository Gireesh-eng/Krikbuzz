import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  attachErrorCollector,
  goToPrimaryView,
  openApp,
} from './helpers';

test.describe('Stats Top 5 Leaders and Tournament Centre', () => {
  test('stats enforces Top 5 rows everywhere and has no duplicate Win Probability card', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await openApp(page);
    await goToPrimaryView(page, 'stats');

    await expect(page.getByRole('heading', { name: 'Champions T5 Cup Stats' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Cap holders' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Live win probability' })).toHaveCount(0);

    // Scope switcher (Season Stats <-> This Match)
    const scopeTabs = page.getByRole('tablist', { name: 'Stats scope' });
    await scopeTabs.getByRole('tab', { name: 'This Match' }).click();
    await expect(scopeTabs.getByRole('tab', { name: 'This Match' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await scopeTabs.getByRole('tab', { name: 'Season Stats' }).click();
    await expect(scopeTabs.getByRole('tab', { name: 'Season Stats' })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    // Verify Top 5 Batters & Top 5 Bowlers tables never exceed 5 rows
    await expect(page.getByRole('heading', { name: 'Top 5 Batters' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Top 5 Bowlers' })).toBeVisible();

    const tables = page.locator('table');
    const tableCount = await tables.count();
    expect(tableCount).toBe(2);
    for (let i = 0; i < tableCount; i++) {
      const rowCount = await tables.nth(i).locator('tbody tr').count();
      expect(rowCount).toBeLessThanOrEqual(5);
    }

    // Exercise batter and bowler sort toggles
    const batSort = page.getByRole('group', { name: 'Sort batters' });
    for (const label of ['HS', '4s', '6s', 'SR', 'Avg', 'Runs']) {
      await batSort.getByRole('button', { name: label }).click();
      await expect(batSort.getByRole('button', { name: label })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
    }

    const bowlSort = page.getByRole('group', { name: 'Sort bowlers' });
    for (const label of ['Economy', 'Best', 'Wickets']) {
      await bowlSort.getByRole('button', { name: label }).click();
      await expect(bowlSort.getByRole('button', { name: label })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
    }

    // All 6 category leaderboards exist and are capped at 5 items
    const categories = [
      'Highest Score',
      'Most Sixes',
      'Most Fours',
      'Best Strike Rate',
      'Best Economy',
      'Best Figures',
    ];
    for (const title of categories) {
      const section = page.getByRole('region', { name: `${title} top 5` });
      await expect(section).toBeVisible();
      const items = await section.locator('ol li').count();
      expect(items).toBeLessThanOrEqual(5);
    }

    await assertNoHorizontalOverflow(page, 'stats');
    errors.assertClean();
  });

  test('tournament view renders stage stepper, group tables, and fixture filters', async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await openApp(page);
    await goToPrimaryView(page, 'tournament');

    await expect(page.getByText(/Champions T5 Cup/i).first()).toBeVisible();
    await expect(page.getByRole('list', { name: 'Tournament stages' })).toBeVisible();

    const tables = page.locator('table');
    expect(await tables.count()).toBeGreaterThanOrEqual(2);

    // Toggle fixture filter buttons (role="group" with aria-pressed buttons)
    const filterGroup = page.getByRole('group', { name: /Filter fixtures/i });
    await expect(filterGroup).toBeVisible();
    const btns = filterGroup.getByRole('button');
    const count = await btns.count();
    expect(count).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < count; i++) {
      await btns.nth(i).click();
      await expect(btns.nth(i)).toHaveAttribute('aria-pressed', 'true');
    }

    await assertNoHorizontalOverflow(page, 'tournament');
    errors.assertClean();
  });
});
