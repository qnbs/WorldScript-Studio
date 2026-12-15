/**
 * #1393 / #1397: the searchable OpenRouter model picker.
 * - Touch (Mobile Chrome, Pixel 5): opens as a bottom sheet, never focuses its search field on open
 *   (that summons the on-screen keyboard), shows many rows, is not covered by the tab bar.
 * - Desktop: mouse and keyboard opens keep focusing the search field; the popover stays on screen.
 * Emulation proves DOM focus, layout and touch scrolling, not the operating-system keyboard: that
 * stays REAL_DEVICE_PENDING until checked on a real phone.
 */
import AxeBuilder from '@axe-core/playwright';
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

const PICKER_NAME = 'Preferred OpenRouter model';

async function openOpenRouterSettings(page: Page): Promise<Locator> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/openrouter.ai/api/v1/models**', (route) => route.fulfill({ json: CATALOG }));
  await page.goto('/');
  await waitForSpaReady(page);
  await selectEnglish(page);
  await ensureBlankProject(page);
  await clickNavItem(page, /Settings/i);
  await page.getByRole('button', { name: 'OpenRouter', exact: true }).click();
  const trigger = page.getByRole('button', { name: PICKER_NAME });
  await expect(trigger).toBeVisible({ timeout: 15000 });
  return trigger;
}

// The settings page has its own "Search settings sections" field; scope to the picker's container.
const pickerSearch = (trigger: Locator) => trigger.locator('xpath=..').getByRole('searchbox');

const focusedTag = (page: Page) => page.evaluate(() => document.activeElement?.tagName ?? '');

async function expectNoSeriousAxeViolations(page: Page, selector: string, label: string) {
  const results = await new AxeBuilder({ page }).include(selector).analyze();
  const serious = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(serious, `${label}: ${JSON.stringify(serious, null, 2)}`).toHaveLength(0);
}

/** Options fully inside both the scroll area and the layout viewport, and actually on top there. */
function countFullyVisibleOptions(listbox: Locator) {
  return listbox.evaluate((lb) => {
    const scroller = lb.parentElement;
    if (!scroller) return 0;
    const area = scroller.getBoundingClientRect();
    const bottom = Math.min(area.bottom, window.innerHeight);
    return Array.from(lb.querySelectorAll<HTMLElement>('[role="option"]')).filter((opt) => {
      const r = opt.getBoundingClientRect();
      if (r.top < area.top || r.bottom > bottom) return false;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return hit !== null && opt.contains(hit);
    }).length;
  });
}

test.describe('OpenRouter model picker (#1393, #1397)', () => {
  test('on a phone it opens as a sheet that shows many models, without the keyboard', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'Mobile Chrome', 'touch path: Mobile Chrome project only');
    const trigger = await openOpenRouterSettings(page);

    await trigger.tap();
    const sheet = page.getByRole('dialog', { name: PICKER_NAME });
    await expect(sheet).toBeVisible();
    const listbox = sheet.getByRole('listbox', { name: PICKER_NAME });
    const search = sheet.getByRole('searchbox');
    await expect(search).not.toBeFocused();
    expect(await focusedTag(page)).not.toBe('INPUT');

    // #1397: many rows at once, nothing hidden behind the tab bar or below the viewport.
    expect(await countFullyVisibleOptions(listbox)).toBeGreaterThanOrEqual(8);
    const sheetBox = await sheet.boundingBox();
    const viewportHeight = page.viewportSize()?.height ?? 0;
    expect(sheetBox && sheetBox.y + sheetBox.height).toBeLessThanOrEqual(viewportHeight + 1);
    await expectNoSeriousAxeViolations(page, '[role="dialog"]', 'model picker sheet');

    // Browsing with a finger is still not an intent to type. Raw CDP touch events go through
    // Chromium's own gesture detection, like a real swipe (Input.synthesizeScrollGesture does not
    // scroll in headless Chromium); the list must actually scroll.
    const scroller = listbox.locator('xpath=..');
    const scrollState = () =>
      scroller.evaluate((el) => ({
        top: el.scrollTop,
        overflow: el.scrollHeight - el.clientHeight,
      }));
    const before = await scrollState();
    expect(before.overflow, 'the fixture catalogue must overflow the sheet').toBeGreaterThan(100);
    const box = await scroller.boundingBox();
    if (!box) throw new Error('model list has no layout box');
    const x = Math.round(box.x + box.width / 2);
    const fromY = Math.round(box.y + box.height * 0.8);
    const toY = Math.round(box.y + box.height * 0.35);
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
    // The swipe leaves the list in momentum scrolling. A tap during a fling only stops it (Chromium,
    // Android and iOS alike) and never reaches the field, so wait until the list rests, as a user
    // would before tapping. Settled = the same scroll offset on two consecutive samples.
    let lastTop = Number.NaN;
    await expect
      .poll(
        async () => {
          const { top } = await scrollState();
          const settled = top === lastTop;
          lastTop = top;
          return settled;
        },
        { intervals: [150] },
      )
      .toBe(true);
    await expect(sheet).toBeVisible();
    await expect(search).not.toBeFocused();
    // The search header stays in view while the list scrolls.
    await expect(search).toBeInViewport();

    // A deliberate tap on the search field focuses it and filters.
    await search.tap();
    await expect(search).toBeFocused();
    await search.fill('zz-no-such-model');
    await expect(listbox.getByRole('option')).toHaveCount(0);
    await expect(sheet.getByRole('status').filter({ hasText: /no results/i })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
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
  test('on desktop the popover stays fully on screen near the bottom edge', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'popover path: Desktop Chrome only');
    const trigger = await openOpenRouterSettings(page);
    await trigger.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await trigger.click();
    const listbox = page.getByRole('listbox', { name: PICKER_NAME });
    await expect(listbox).toBeVisible();
    const panel = await listbox.locator('xpath=..').boundingBox();
    const viewportHeight = page.viewportSize()?.height ?? 0;
    if (!panel) throw new Error('popover has no layout box');
    expect(panel.y).toBeGreaterThanOrEqual(0);
    expect(panel.y + panel.height).toBeLessThanOrEqual(viewportHeight + 1);
    expect(await countFullyVisibleOptions(listbox)).toBeGreaterThanOrEqual(5);
    await expectNoSeriousAxeViolations(page, '[role="listbox"]', 'model picker popover');
  });
});
