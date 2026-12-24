/** Throwaway evidence: the real 1.29.11 build is replaced by the real 1.29.12 build on the same address, with two open tabs. */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { clickNavItem, ensureBlankProject, selectEnglish, waitForSpaReady } from '../helpers';

const OLD = path.resolve('evidence-builds/old');
const NEW = path.resolve('evidence-builds/new');
const STORED = 'Größe, Straße, 海は静かだった. This sentence is stored.';
const LATE = ' This one was typed just now.';
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};

let dist = OLD;
let server: http.Server;
let url = '';

test.beforeEach(async () => {
  dist = OLD;
  const html = await readFile(path.join(OLD, 'index.html'), 'utf8');
  const base = html.match(/src="(\/(?:[^"/]+\/)*)assets\//)?.[1] ?? '/';
  server = http.createServer(async (request, response) => {
    const name = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    const file = path.join(dist, name.slice(base.length) || 'index.html');
    if (!name.startsWith(base) || !file.startsWith(dist + path.sep) || !existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
    response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
    response.end(await readFile(file));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://app.localhost:${(server.address() as AddressInfo).port}${base}`;
});
test.afterEach(() => {
  server.closeAllConnections();
  server.close();
});

const editor = (page: Page) => page.getByTestId('manuscript-editor-textarea').first();
const versions = (page: Page) =>
  page.evaluate(async () =>
    (await caches.keys()).filter((name) => name.startsWith('worldscript-static-')).sort(),
  );
const mark = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { mark: boolean }).mark = true;
  });
const marked = (page: Page) =>
  page.evaluate(() => (window as unknown as { mark?: boolean }).mark === true);

async function openManuscript(page: Page): Promise<void> {
  await waitForSpaReady(page);
  await clickNavItem(page, /Manuscript/i);
  await expect(editor(page)).toBeVisible({ timeout: 20_000 });
}

/** Two tabs of the published version, both showing the stored sentence. */
async function openTwoTabs(context: BrowserContext): Promise<[Page, Page]> {
  const first = await context.newPage();
  await first.goto(url);
  await waitForSpaReady(first);
  await selectEnglish(first);
  await ensureBlankProject(first);
  await first.waitForFunction(
    () => navigator.serviceWorker.controller?.state === 'activated',
    undefined,
    { timeout: 180_000 },
  );
  await openManuscript(first);
  await editor(first).fill(STORED);
  await first.waitForTimeout(4_000);
  const second = await context.newPage();
  await second.goto(url);
  await openManuscript(second);
  await expect(editor(second)).toHaveValue(STORED);
  expect(await versions(second)).toEqual(['worldscript-static-v1.29.11']);
  await mark(first);
  await mark(second);
  return [first, second];
}

/** The newer version is found and downloaded in the background, as after opening the app. */
async function deliver(page: Page): Promise<string> {
  dist = NEW;
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update();
    const worker = registration?.installing ?? registration?.waiting;
    if (!worker) return 'not found';
    for (let i = 0; i < 1_200 && worker.state === 'installing'; i++)
      await new Promise((r) => setTimeout(r, 100));
    return worker.state;
  });
}

async function expectNewVersion(context: BrowserContext, text: string): Promise<void> {
  for (const page of context.pages()) await page.close();
  const page = await context.newPage();
  await page.goto(url);
  await openManuscript(page);
  await expect(editor(page)).toHaveValue(text);
  // 1.29.12 adds the build to the name on purpose; exactly one store, the new one, may be left.
  expect(await versions(page)).toEqual([
    expect.stringMatching(/^worldscript-static-v1\.29\.12\+[0-9a-f]+$/),
  ]);
  await page.screenshot({ path: test.info().outputPath('after.png') });
}

test.setTimeout(420_000);

test('stored text: both tabs stay until the update is asked for, then the text is unchanged', async ({
  context,
}) => {
  const [first, second] = await openTwoTabs(context);
  expect(await deliver(second)).toBe('installed');
  await second.waitForTimeout(12_000);
  expect([await marked(first), await marked(second)], 'no tab reloads on its own').toEqual([
    true,
    true,
  ]);
  await second.screenshot({ path: test.info().outputPath('offer.png') });
  await second.getByRole('button', { name: 'Update now' }).click();
  await second.waitForFunction(() => !(window as unknown as { mark?: boolean }).mark, undefined, {
    timeout: 30_000,
  });
  await openManuscript(second);
  await expect(editor(second)).toHaveValue(STORED);
  await expectNewVersion(context, STORED);
});

test('text typed in one tab just before the other tab updates is kept', async ({ context }) => {
  const [first, second] = await openTwoTabs(context);
  expect(await deliver(second)).toBe('installed');
  await expect(second.getByRole('button', { name: 'Update now' })).toBeVisible({ timeout: 20_000 });
  await first.bringToFront();
  await editor(first).fill(STORED + LATE);
  await second.getByRole('button', { name: 'Update now' }).click();
  await second.waitForTimeout(12_000);
  await expectNewVersion(context, STORED + LATE);
});

test('text whose saving fails stays on screen when the update arrives', async ({ context }) => {
  const [first, second] = await openTwoTabs(context);
  await first.evaluate(() => {
    const target = window as unknown as { storageBroken: boolean };
    target.storageBroken = true;
    for (const name of ['put', 'add'] as const) {
      const original = IDBObjectStore.prototype[name];
      IDBObjectStore.prototype[name] = function (this: IDBObjectStore, ...args: [unknown]) {
        if (target.storageBroken) throw new DOMException('no space left', 'QuotaExceededError');
        return original.apply(this, args);
      } as typeof original;
    }
  });
  await editor(first).fill(STORED + LATE);
  expect(await deliver(second)).toBe('installed');
  await first.waitForTimeout(12_000);
  expect(await marked(first), 'the tab with unstored text did not reload').toBe(true);
  await expect(editor(first)).toHaveValue(STORED + LATE);
  await first.screenshot({ path: test.info().outputPath('unstored.png') });
  await first.evaluate(() => {
    (window as unknown as { storageBroken: boolean }).storageBroken = false;
  });
  await editor(first).fill(`${STORED + LATE} Saved.`);
  await first.waitForTimeout(4_000);
  await expectNewVersion(context, `${STORED + LATE} Saved.`);
});
