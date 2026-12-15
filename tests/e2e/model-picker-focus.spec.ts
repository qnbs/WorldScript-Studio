/**
 * #1393: the searchable OpenRouter model picker must not focus its search field when opened by
 * touch (that summons the on-screen keyboard over the list). Desktop mouse and keyboard opens keep
 * focusing it. Emulated touch (Mobile Chrome project) proves DOM focus and touch scrolling, not the
 * operating-system keyboard: that stays REAL_DEVICE_PENDING until checked on a real phone.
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

// The settings page has its own "Search settings sections" field; scope to the picker's container.
const pickerSearch = (trigger: Locator) => trigger.locator('xpath=..').getByRole('searchbox');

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
    const search = pickerSearch(trigger);
    await expect(search).not.toBeFocused();
    expect(await focusedTag(page)).not.toBe('INPUT');

    // Browsing the list with a finger is still not an intent to type. Raw CDP touch events go through
    // Chromium's own gesture detection, like a real swipe (Input.synthesizeScrollGesture does not
    // scroll in headless Chromium); the list must actually scroll.
    const panel = listbox.locator('xpath=..');
    const scrollState = () =>
      panel.evaluate((el) => ({
        top: el.scrollTop,
        overflow: el.scrollHeight - el.clientHeight,
      }));
    // The swipe must start on screen, inside the panel.
    await panel.scrollIntoViewIfNeeded();
    const before = await scrollState();
    expect(before.overflow, 'the fixture catalogue must overflow the panel').toBeGreaterThan(100);
    const box = await panel.boundingBox();
    if (!box) throw new Error('model list panel has no layout box');
    const x = Math.round(box.x + box.width / 2);
    const fromY = Math.round(box.y + box.height * 0.8);
    const toY = Math.round(box.y + box.height * 0.2);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y: fromY }],
    });
    for (let step = 1; step <= 10; step++) {
      const y = Math.round(fromY + ((toY - fromY) * step) / 10);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(async () => (await scrollState()).top).toBeGreaterThan(before.top);
    await expect(listbox).toBeVisible();
    await expect(search).not.toBeFocused();
    expect(await focusedTag(page)).not.toBe('INPUT');

    // A deliberate tap on the search field focuses it and filters.
    await search.tap();
    await expect(search).toBeFocused();
    // Independent of whether the cloud policy let the (mocked) catalogue load or the fallback list shows.
    await search.fill('zz-no-such-model');
    await expect(listbox.getByRole('option')).toHaveCount(0);
    await expect(
      trigger
        .locator('xpath=..')
        .getByRole('status')
        .filter({ hasText: /no results/i }),
    ).toBeVisible();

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
    await expect(pickerSearch(trigger)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(pickerSearch(trigger)).toBeFocused();
  });
});
