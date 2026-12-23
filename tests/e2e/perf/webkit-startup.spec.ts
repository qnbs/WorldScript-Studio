import { writeFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { ensureBlankProject, selectEnglish, waitForSpaReady } from '../helpers';

// Evidence only (#1348): does the app reach its main view after "Blank Manuscript", and what is on screen if not?
const label = process.env['STARTUP_LABEL'] ?? 'unlabelled';

test('startup', async ({ page }, info) => {
  const log: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') log.push(`console.${m.type()} ${m.text()}`);
  });
  page.on('pageerror', (e) => log.push(`pageerror ${e.message}`));
  page.on('requestfailed', (r) => log.push(`requestfailed ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => {
    if (r.status() >= 400) log.push(`http ${r.status()} ${r.url()}`);
  });
  page.on('framenavigated', (f) => log.push(`navigated ${f.url()}`));
  const start = Date.now();
  try {
    await page.goto('/');
    await waitForSpaReady(page);
    await selectEnglish(page);
    await ensureBlankProject(page);
    console.log(`STARTUP ${label} ok ${Date.now() - start}ms`);
  } catch (error) {
    const name = `${process.env['PERF_OUT'] ?? '.'}/${label}-${info.repeatEachIndex}`;
    const body = await page
      .locator('body')
      .textContent()
      .catch(() => 'no body');
    console.log(`STARTUP ${label} FAIL ${Date.now() - start}ms`);
    for (const line of log.slice(0, 25)) console.log(`STARTUPLOG ${label} ${line.slice(0, 300)}`);
    console.log(`STARTUPBODY ${label} ${(body ?? '').replace(/\s+/g, ' ').slice(0, 500)}`);
    await page.screenshot({ path: `${name}.png` }).catch(() => {});
    writeFileSync(`${name}.html`, await page.content().catch(() => ''));
    throw error;
  }
});
