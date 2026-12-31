/**
 * Mobile viewport smoke — runs under Mobile Chrome project in CI (Pixel 5).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  ensureBlankProject,
  ensureWelcomePortalEntry,
  selectEnglish,
  waitForMainChrome,
  waitForSpaReady,
} from './helpers';

const isCI = process.env['CI'] === 'true';

test.describe('Mobile shell', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!isCI, 'CI-only E2E suite');
    await page.goto('/');
    await waitForSpaReady(page);
  });

  test('bottom tab bar or sidebar is usable after blank project', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'Mobile Chrome', 'Mobile Chrome project only');
    await selectEnglish(page);
    await ensureBlankProject(page);
    const mobileTabs = page.locator('[data-tour="nav-mobile"]');
    const sidebar = page.locator('#sidebar');
    await expect(mobileTabs.or(sidebar).first()).toBeVisible({ timeout: 20000 });
  });
});

/** Goes to a view and checks that every button of the header is on the screen. */
async function openView(page: Page, view: string): Promise<Locator> {
  await page.evaluate((name) => {
    location.hash = `#/${name}`;
  }, view);
  const buttons = page.locator('header[data-tour="app-header"]').getByRole('button');
  for (const button of await buttons.filter({ visible: true }).all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  return page.locator('main');
}

/** How much of the cell beside each card for something new stays empty, in pixels. */
async function emptyBesideCards(main: Locator): Promise<number[]> {
  const cards = main.locator('button.border-dashed');
  await expect(cards).toHaveCount(2);
  return cards.evaluateAll((all) =>
    all.map((card) => (card.parentElement?.clientWidth ?? 0) - card.getBoundingClientRect().width),
  );
}

// Long titles and writing from right to left broke these screens on phones (#1582).
for (const language of ['ru', 'ar']) {
  const texts: Record<string, string> = JSON.parse(
    readFileSync(path.resolve('locales', language, 'portal.json'), 'utf8'),
  );

  test(`the first screens fit a narrow phone in ${language}`, async ({ page }) => {
    test.skip(!isCI, 'CI-only E2E suite');
    const press = (key: string) =>
      page
        .getByRole('button', { name: texts[key] ?? key })
        .first()
        .click();
    await page.setViewportSize({ width: 360, height: 740 });
    await page.addInitScript((value) => {
      localStorage.setItem('worldscript-language', value);
    }, language);
    await page.goto('/');
    await ensureWelcomePortalEntry(page);
    await press('portal.welcome.newProject');
    await press('portal.new.blank.title');
    await waitForMainChrome(page);

    const tips = (await openView(page, 'dashboard')).locator('ul.list-disc').first();
    const room = await tips.evaluate((list) =>
      Number.parseFloat(getComputedStyle(list).paddingInlineStart),
    );
    expect(room).toBeGreaterThanOrEqual(16);

    for (const view of ['characters', 'world']) {
      const empty = await emptyBesideCards(await openView(page, view));
      expect(Math.max(...empty), view).toBeLessThanOrEqual(1);
      // Once more, now that the title of this view is surely there.
      await openView(page, view);
    }
  });
}
