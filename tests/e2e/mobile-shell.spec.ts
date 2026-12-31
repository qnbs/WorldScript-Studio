/**
 * Mobile viewport smoke — runs under Mobile Chrome project in CI (Pixel 5).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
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

// Long titles and writing from right to left broke these screens on phones (#1582).
for (const language of ['ru', 'ar']) {
  const texts: Record<string, string> = JSON.parse(
    readFileSync(path.resolve('locales', language, 'portal.json'), 'utf8'),
  );
  const button = (page: Page, key: string) =>
    page.getByRole('button', { name: texts[key] ?? key }).first();

  test(`the first screens fit a narrow phone in ${language}`, async ({ page }) => {
    test.skip(!isCI, 'CI-only E2E suite');
    await page.setViewportSize({ width: 360, height: 740 });
    await page.addInitScript((value) => {
      localStorage.setItem('worldscript-language', value);
    }, language);
    await page.goto('/');
    await ensureWelcomePortalEntry(page);
    await button(page, 'portal.welcome.newProject').click();
    await button(page, 'portal.new.blank.title').click();
    await waitForMainChrome(page);

    const header = page.locator('header[data-tour="app-header"]');
    for (const view of ['dashboard', 'characters', 'world']) {
      await page.evaluate((name) => {
        location.hash = `#/${name}`;
      }, view);
      const main = page.locator('main');
      if (view === 'dashboard') {
        // The dots of the tips stand inside their card.
        const tips = main.locator('ul.list-disc').first();
        const room = await tips.evaluate((list) => {
          const style = getComputedStyle(list);
          return Number.parseFloat(style.paddingInlineStart);
        });
        expect(room).toBeGreaterThanOrEqual(16);
      } else {
        // Both cards for something new are as wide as the screen allows.
        const cards = main.locator('button.border-dashed');
        await expect(cards).toHaveCount(2);
        const widths = await cards.evaluateAll((all) =>
          all.map((card) => [card.clientWidth, card.parentElement?.clientWidth ?? 0]),
        );
        for (const [card, cell] of widths) expect((cell ?? 0) - (card ?? 0)).toBeLessThanOrEqual(4);
      }
      for (const control of await header.getByRole('button').filter({ visible: true }).all()) {
        await expect(control).toBeInViewport({ ratio: 1 });
      }
    }
  });
}
