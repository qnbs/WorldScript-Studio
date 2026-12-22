// Evidence branch only (#1459), never merged: the tools column in every language.
import { test } from '@playwright/test';
import { ensureBlankProject, selectEnglish, waitForSpaReady } from './helpers';

const LANGUAGES = 'en de fr es it pt ru ja zh ko ar he fa el fi hu is eu sv vi'.split(' ');
test('shots', async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await waitForSpaReady(page);
  await selectEnglish(page);
  await ensureBlankProject(page);
  await page.waitForTimeout(3000);
  for (const lang of LANGUAGES) {
    await page.evaluate((l) => localStorage.setItem('worldscript-language', l), lang);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.reload();
    await waitForSpaReady(page);
    await page.locator('#sidebar').getByRole('button').nth(2).click();
    await page.locator('#writer-panel-tools').waitFor();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `shots/${lang}-1280.png` });
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `shots/${lang}-1024.png` });
  }
});
