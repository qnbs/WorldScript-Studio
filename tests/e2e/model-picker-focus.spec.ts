/**
 * #1393: the searchable OpenRouter model picker must not focus its search field when opened by
 * touch (that summons the on-screen keyboard over the list). Desktop mouse and keyboard opens keep
 * focusing it. Emulated touch proves the DOM focus behaviour, not the operating-system keyboard;
 * the keyboard itself needs a real device.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import { clickNavItem, ensureBlankProject, selectEnglish, waitForSpaReady } from './helpers';

// A synthetic public catalogue: no account, no key, no request leaves the test.
const CATALOG = {
  data: Array.from({ length: 40 }, (_, i) => ({
    id: `fixture/model-${String(i).padStart(2, '0')}:free`,
    name: `Fixture Model ${String(i).padStart(2, '0')}`,
    context_length: 8192,
    pricing: { prompt: '0', completion: '0' },
  })),
};

async function openOpenRouterSettings(page: Page): Promise<Locator> {
  await page.route('**/openrouter.ai/api/v1/models**', (route) => route.fulfill({ json: CATALOG }));
  await page.goto('/');
  await waitForSpaReady(page);
  await selectEnglish(page);
  await ensureBlankProject(page);
  await clickNavItem(page, /Settings/i);
  await page.getByRole('button', { name: 'OpenRouter', exact: true }).click();
  const trigger = page.getByRole('button', { name: 'Preferred OpenRouter model' });
  await expect(trigger).toBeVisible({ timeout: 15000 });
  return trigger;
}

const focusedTag = (page: Page) => page.evaluate(() => document.activeElement?.tagName ?? '');

test.describe('OpenRouter model picker focus (#1393)', () => {
  test('a touch tap opens and scrolls the list without focusing the search field', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'Mobile Chrome', 'touch path: Mobile Chrome project only');
    const trigger = await openOpenRouterSettings(page);

    await trigger.tap();
    const listbox = page.getByRole('listbox', { name: 'Preferred OpenRouter model' });
    await expect(listbox).toBeVisible();
    const search = page.getByRole('searchbox');
    await expect(search).not.toBeFocused();
    expect(await focusedTag(page)).not.toBe('INPUT');

    // Browsing the list is still not an intent to type.
    await listbox.hover();
    await page.mouse.wheel(0, 400);
    await expect(listbox).toBeVisible();
    await expect(search).not.toBeFocused();

    // A deliberate tap on the search field focuses it and filters.
    await search.tap();
    await expect(search).toBeFocused();
    // Independent of whether the cloud policy let the (mocked) catalogue load or the fallback list shows.
    await search.fill('zz-no-such-model');
    await expect(listbox.getByRole('option')).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: /no results/i })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(listbox).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('desktop mouse and keyboard opens keep focusing the search field', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'mouse/keyboard path: Desktop Chrome only');
    const trigger = await openOpenRouterSettings(page);

    await trigger.click();
    await expect(page.getByRole('searchbox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(page.getByRole('searchbox')).toBeFocused();
  });
});
