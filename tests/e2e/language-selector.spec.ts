/**
 * #1397 slice 2: the welcome-screen language selector follows the shared selection contract.
 * - Touch (Mobile Chrome): a bottom sheet that shows many languages, with no implicit search focus
 *   (the #1393 defect class, here on the very first screen a new user sees).
 * - Desktop: a measured popover portalled to <body>; mouse and keyboard opens focus the search.
 * Emulation proves DOM focus and layout, not the operating-system keyboard (REAL_DEVICE_PENDING).
 */
import { expect, type Page, test } from '@playwright/test';
import { ensureWelcomePortalEntry, waitForSpaReady } from './helpers';
import { countFullyVisibleOptions, expectNoSeriousAxeViolations } from './selectionHelpers';

test.use({ locale: 'en-US' });

const SELECTOR_NAME = /Welcome screen language/;

async function openWelcomePortal(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await waitForSpaReady(page);
  await ensureWelcomePortalEntry(page);
  const trigger = page.getByTestId('welcome-portal').getByRole('button', { name: SELECTOR_NAME });
  await expect(trigger).toBeVisible({ timeout: 15000 });
  return trigger;
}

const triggerIsFocused = (page: Page) =>
  page.evaluate(() =>
    /Welcome screen language/.test(document.activeElement?.getAttribute('aria-label') ?? ''),
  );

test.describe('Language selector (#1397)', () => {
  test('on a phone it opens as a sheet with many languages and no keyboard', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'Mobile Chrome', 'touch path: Mobile Chrome project only');
    const trigger = await openWelcomePortal(page);

    await trigger.tap();
    const sheet = page.getByRole('dialog', { name: SELECTOR_NAME });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('searchbox')).not.toBeFocused();
    const listbox = sheet.getByRole('listbox');
    expect(await countFullyVisibleOptions(listbox)).toBeGreaterThanOrEqual(8);
    const box = await sheet.boundingBox();
    const viewport = page.viewportSize();
    expect(box && viewport && box.y + box.height <= viewport.height + 1).toBe(true);
    await expectNoSeriousAxeViolations(page, '[role="dialog"]', 'language sheet');

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    expect(await triggerIsFocused(page)).toBe(true);
  });

  test('on desktop the popover is portalled, on screen, and mouse or keyboard opens focus the search', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'popover path: Desktop Chrome only');
    const trigger = await openWelcomePortal(page);

    await trigger.click();
    const layer = page.locator('body > [data-placement]');
    await expect(layer.getByRole('listbox')).toBeVisible();
    await expect(layer.getByRole('searchbox')).toBeFocused();
    const box = await layer.boundingBox();
    const viewport = page.viewportSize();
    expect(box && viewport && box.y >= 0 && box.y + box.height <= viewport.height).toBe(true);
    await expectNoSeriousAxeViolations(page, 'body > [data-placement]', 'language popover');

    await page.keyboard.press('Escape');
    await expect(layer).toHaveCount(0);
    expect(await triggerIsFocused(page)).toBe(true);

    await page.keyboard.press('Enter');
    await expect(page.locator('body > [data-placement]').getByRole('searchbox')).toBeFocused();
  });
});
