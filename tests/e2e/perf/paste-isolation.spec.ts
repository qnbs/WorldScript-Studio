import { type Browser, expect, type Page, test } from '@playwright/test';
import { clickNavItem, ensureBlankProject, selectEnglish, waitForSpaReady } from '../helpers';
import { manuscriptFixture } from './fixture';

// Evidence only (#1348): how much of the freeze after pasting a long chapter belongs to the browser's own text field?
const { text, words } = manuscriptFixture(100_000);
const FIELD = 'manuscript-editor-textarea';

interface TraceEvent {
  name: string;
  ph: string;
  dur?: number;
}

async function openBare(page: Page, attributes: string) {
  await page.goto('/WorldScript-Studio/robots.txt').catch(() => {});
  await page.setContent(
    `<style>textarea{width:768px;height:800px;padding:48px;font:16px/1.6 sans-serif}</style><textarea data-testid="${FIELD}" ${attributes}></textarea>`,
  );
}

async function openApp(page: Page, hideMirror: boolean) {
  await page.goto('/');
  await waitForSpaReady(page);
  await selectEnglish(page);
  await ensureBlankProject(page);
  await clickNavItem(page, /Manuscript/i);
  const field = page.getByTestId(FIELD).first();
  await field.waitFor({ state: 'visible', timeout: 15_000 }).catch(async () => {
    await page.getByText('Chapter 1', { exact: true }).first().click();
  });
  await expect(field).toBeVisible();
  if (hideMirror) {
    await page.addStyleTag({
      content: '[data-testid="manuscript-editor-mirror"]{display:none !important}',
    });
  }
}

type Insert = 'insertText' | 'clipboard' | 'value';

async function insert(page: Page, how: Insert) {
  const field = page.getByTestId(FIELD).first();
  await field.focus();
  if (how === 'insertText') return page.keyboard.insertText(text);
  if (how === 'clipboard') return page.keyboard.press('Control+V');
  return field.evaluate((el, value) => {
    (el as HTMLTextAreaElement).value = value;
  }, text);
}

async function measure(browser: Browser, page: Page, name: string, how: Insert) {
  await page.evaluate(() => {
    const probe = { last: performance.now(), blocked: 0, max: 0 };
    Object.assign(window, { pasteProbe: probe });
    const tick = () => {
      const now = performance.now();
      const gap = now - probe.last;
      if (gap > 100) probe.blocked += gap;
      probe.max = Math.max(probe.max, gap);
      probe.last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await browser.startTracing(page, {
    categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'],
  });
  await insert(page, how);
  await page.waitForTimeout(9000);
  const trace = JSON.parse((await browser.stopTracing()).toString()) as {
    traceEvents: TraceEvent[];
  };
  const probe = await page.evaluate(
    () => (window as unknown as { pasteProbe: { blocked: number; max: number } }).pasteProbe,
  );
  const totals = new Map<string, number>();
  for (const event of trace.traceEvents) {
    if (event.ph === 'X' && event.dur) {
      totals.set(event.name, (totals.get(event.name) ?? 0) + event.dur / 1000);
    }
  }
  const top = [...totals]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([event, ms]) => `${event}=${Math.round(ms)}`);
  const length = await page
    .getByTestId(FIELD)
    .first()
    .evaluate((el) => (el as HTMLTextAreaElement).value.length);
  expect(length).toBe(text.length);
  console.log(
    `PASTE ${name} ${how} | blocked ${Math.round(probe.blocked)} max ${Math.round(probe.max)} | ${top.join(' ')}`,
  );
}

const cases: Array<[string, Insert, (page: Page) => Promise<void>]> = [
  ['bare', 'insertText', (page) => openBare(page, 'spellcheck="false"')],
  ['bare', 'clipboard', (page) => openBare(page, 'spellcheck="false"')],
  ['bare', 'value', (page) => openBare(page, 'spellcheck="false"')],
  ['app', 'insertText', (page) => openApp(page, false)],
  ['app', 'clipboard', (page) => openApp(page, false)],
  ['app-no-mirror', 'clipboard', (page) => openApp(page, true)],
];

for (const [name, how, open] of cases) {
  test(`${name} ${how} ${words} words`, async ({ page, browser, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/');
    await page.evaluate((value) => navigator.clipboard.writeText(value), text);
    await open(page);
    await measure(browser, page, name, how);
  });
}
