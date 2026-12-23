/**
 * QNBS-v3 (#518): a real service-worker update against the running app. The tab must never reload on its own while an edit is not stored.
 */
import { expect, type Page, test } from '@playwright/test';
import { clickNavItem, ensureBlankProject, selectEnglish, waitForSpaReady } from './helpers';

const STORED = 'This sentence is stored.';
const UNSAVED = ' This one is not stored yet.';

const editor = (page: Page) => page.getByTestId('manuscript-editor-textarea').first();

async function openManuscript(page: Page): Promise<void> {
  await clickNavItem(page, /Manuscript/i);
  await expect(editor(page)).toBeVisible({ timeout: 20_000 });
}

/** Starts a project with one stored sentence, on a page this app's own worker already controls. */
async function startWithStoredText(page: Page): Promise<void> {
  await page.goto('/');
  await waitForSpaReady(page);
  await selectEnglish(page);
  await ensureBlankProject(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  await openManuscript(page);
  await editor(page).fill(STORED);
  // The autosave waits one second after the last edit; the reload then proves the sentence is stored.
  await page.waitForTimeout(3_000);
  await page.reload();
  await waitForSpaReady(page);
  await openManuscript(page);
  await expect(editor(page)).toHaveValue(STORED);
  await page.evaluate(() => {
    (window as unknown as { sameDocument: boolean }).sameDocument = true;
  });
}

/** Every IndexedDB write of this page fails, or stays pending, until it is switched back. */
async function breakStorage(page: Page): Promise<void> {
  await page.evaluate(() => {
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
}

async function setVisibility(page: Page, state: 'visible' | 'hidden'): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => value === 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

/** Serves a newer worker and waits until it has pruned the old caches and taken over the page. */
async function deployUpdate(page: Page): Promise<void> {
  await page.context().route('**/sw.js', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      /const APP_VERSION\s+= '[^']+'/,
      "const APP_VERSION = '99.0.0'",
    );
    expect(body).toContain("'99.0.0'");
    await route.fulfill({ response, body });
  });
  await page.evaluate(async () => {
    const taken = new Promise<void>((resolve) => {
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
    });
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update();
    await taken;
  });
}

const sameDocument = (page: Page) =>
  page.evaluate(() => (window as unknown as { sameDocument?: boolean }).sameDocument === true);

/** The longest automatic path is the 8-second flush limit, so ten seconds cover it. */
async function expectNoReload(page: Page): Promise<void> {
  let reloaded = false;
  page.once('framenavigated', () => {
    reloaded = true;
  });
  await page.waitForTimeout(10_000);
  expect(reloaded, 'the page reloaded without being asked').toBe(false);
  expect(await sameDocument(page)).toBe(true);
  await expect(editor(page)).toHaveValue(STORED + UNSAVED);
}

test.describe('App update while an edit is not stored', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'needs service worker routing');
  test.setTimeout(120_000);

  test('a healthy save still ends in an automatic reload that keeps the text', async ({ page }) => {
    await startWithStoredText(page);
    await editor(page).fill(STORED + UNSAVED);
    const reloaded = page.waitForEvent('framenavigated', { timeout: 20_000 });
    await deployUpdate(page).catch(() => undefined);
    await reloaded;
    await waitForSpaReady(page);
    expect(await sameDocument(page)).toBe(false);
    await openManuscript(page);
    await expect(editor(page)).toHaveValue(STORED + UNSAVED);
  });

  test('a visible tab whose save fails keeps the text on screen', async ({ page }) => {
    await startWithStoredText(page);
    await breakStorage(page);
    await editor(page).fill(STORED + UNSAVED);
    await deployUpdate(page).catch(() => undefined);
    await expectNoReload(page);
  });

  test('a hidden tab whose save failed keeps the text when it returns', async ({ page }) => {
    await startWithStoredText(page);
    await breakStorage(page);
    await editor(page).fill(STORED + UNSAVED);
    await setVisibility(page, 'hidden');
    await deployUpdate(page);
    await setVisibility(page, 'visible').catch(() => undefined);
    await expectNoReload(page);
  });
});
