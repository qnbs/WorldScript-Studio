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

async function openView(page: Page, view: string, title: Locator, expectedTitle: string) {
  await page.evaluate((name) => {
    location.hash = `#/${name}`;
  }, view);
  await expect(title).toHaveText(expectedTitle);
  return page.locator('main');
}

async function expectHeaderButtonsInViewport(header: Locator): Promise<void> {
  const buttons = header.getByRole('button').filter({ visible: true });
  await expect(buttons.first()).toBeVisible();
  for (const button of await buttons.all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  const overlap = await buttons.evaluateAll((elements) => {
    const bounds = elements
      .map((element) => element.getBoundingClientRect())
      .sort((first, second) => first.left - second.left);
    return bounds.reduce(
      (largest, current, index) =>
        Math.max(largest, (bounds[index - 1]?.right ?? current.left) - current.left),
      0,
    );
  });
  expect(overlap).toBe(0);
}

async function cardWidthErrors(main: Locator): Promise<number[]> {
  const cards = main.locator('button.border-dashed');
  await expect(cards).toHaveCount(2);
  return cards.evaluateAll((all) =>
    all.map((card) =>
      Math.abs((card.parentElement?.clientWidth ?? 0) - card.getBoundingClientRect().width),
    ),
  );
}

// Long titles and writing from right to left broke these screens on phones (#1582).
for (const language of ['ru', 'ar']) {
  const texts: Record<string, string> = JSON.parse(
    readFileSync(path.resolve('locales', language, 'portal.json'), 'utf8'),
  );
  const viewTitles: Record<string, string> = JSON.parse(
    readFileSync(path.resolve('locales', language, 'sidebar.json'), 'utf8'),
  );

  test(`the first screens fit a phone and the header fits a narrow tablet in ${language}`, async ({
    page,
  }) => {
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

    const header = page.locator('header[data-tour="app-header"]');
    const title = header.getByRole('heading', { level: 1 });
    const open = (view: string) => openView(page, view, title, viewTitles[`sidebar.${view}`] ?? '');
    const tips = (await open('dashboard')).locator('ul.list-disc').first();
    const room = await tips.evaluate((list) =>
      Number.parseFloat(getComputedStyle(list).paddingInlineStart),
    );
    expect(room).toBeGreaterThanOrEqual(16);
    await expectHeaderButtonsInViewport(header);

    for (const view of ['characters', 'world']) {
      const widthErrors = await cardWidthErrors(await open(view));
      expect(Math.max(...widthErrors), view).toBeLessThanOrEqual(1);
      await expectHeaderButtonsInViewport(header);
    }

    await page.setViewportSize({ width: 640, height: 800 });
    // Lengthen the localized title so the regression stays covered when translations change.
    const longTitle = `${(await title.textContent()) ?? ''} `.repeat(8).trimEnd();
    await title.evaluate((heading, text) => {
      heading.textContent = text;
    }, longTitle);
    await expectHeaderButtonsInViewport(header);
    const titleIsTruncated = await title.evaluate(
      (heading) => heading.clientWidth > 0 && heading.scrollWidth > heading.clientWidth,
    );
    expect(titleIsTruncated).toBe(true);
    await expect(title).toHaveCSS('text-overflow', 'ellipsis');
    await expect(title).toHaveCSS('overflow-x', 'hidden');
    await expect(title).toHaveCSS('white-space', 'nowrap');

    const paletteButton = header.locator('[data-tour="command-palette-trigger"]');
    const paletteLabel = paletteButton.locator('span');
    await expect(paletteLabel).toHaveCSS('text-overflow', 'ellipsis');
    await expect(paletteLabel).toHaveCSS('white-space', 'nowrap');
    await expect(paletteButton).toHaveAccessibleName((await paletteLabel.textContent()) ?? '');
    const containment = await paletteLabel.evaluate((label) => {
      const bounds = label.getBoundingClientRect();
      const buttonBounds = label.closest('button')?.getBoundingClientRect();
      if (!buttonBounds) throw new Error('The search label must be inside its button.');
      return {
        width: bounds.width,
        overflow: Math.max(
          buttonBounds.left - bounds.left,
          bounds.right - buttonBounds.right,
          buttonBounds.top - bounds.top,
          bounds.bottom - buttonBounds.bottom,
        ),
      };
    });
    expect(containment.width).toBeGreaterThan(0);
    expect(containment.overflow).toBeLessThanOrEqual(0);
  });
}
