/**
 * QNBS-v3 (#518): a real service-worker update against the running app. The tab must never reload on its own while an edit is not stored.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, type Page, test } from '@playwright/test';
import { clickNavItem, ensureBlankProject, selectEnglish, waitForSpaReady } from './helpers';

const STORED = 'This sentence is stored.';
const UNSAVED = ' This one is not stored yet.';

/**
 * A proxy in front of the app that can start to deliver a newer worker. Playwright's own routing does not see the request a browser makes for a worker update.
 */
interface Deployment {
  url: string;
  release: () => void;
  close: () => void;
}

async function startDeployment(target: string): Promise<Deployment> {
  let released = false;
  const { hostname, port } = new URL(target);
  const server = http.createServer((request, response) => {
    const isWorker = request.url?.split('?')[0]?.endsWith('/sw.js');
    const headers = { ...request.headers, 'accept-encoding': 'identity' };
    if (isWorker) {
      // Otherwise the app's server answers "not modified" without a body, and an empty worker would be delivered.
      delete headers['if-none-match'];
      delete headers['if-modified-since'];
    }
    const upstream = http.request(
      {
        hostname,
        port,
        path: request.url,
        method: request.method,
        headers,
      },
      (reply) => {
        if (!released || !isWorker) {
          response.writeHead(reply.statusCode ?? 502, reply.headers);
          reply.pipe(response);
          return;
        }
        const chunks: Buffer[] = [];
        reply.on('data', (chunk: Buffer) => chunks.push(chunk));
        reply.on('end', () => {
          const body = Buffer.concat(chunks)
            .toString()
            .replace(/const APP_VERSION\s+= '[^']+'/, "const APP_VERSION = '99.0.0'");
          response.writeHead(200, {
            'content-type': 'text/javascript',
            'cache-control': 'no-store',
          });
          response.end(body);
        });
      },
    );
    upstream.on('error', () => response.destroy());
    request.pipe(upstream);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    release: () => {
      released = true;
    },
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

let deployment: Deployment;
test.beforeEach(async ({ baseURL }) => {
  deployment = await startDeployment(new URL(baseURL ?? '').origin);
});
test.afterEach(() => deployment.close());

const editor = (page: Page) => page.getByTestId('manuscript-editor-textarea').first();

async function openManuscript(page: Page): Promise<void> {
  await clickNavItem(page, /Manuscript/i);
  await expect(editor(page)).toBeVisible({ timeout: 20_000 });
}

/** Starts a project with one stored sentence, on a page this app's own worker already controls. */
async function startWithStoredText(page: Page): Promise<void> {
  await page.goto(deployment.url);
  await waitForSpaReady(page);
  await selectEnglish(page);
  await ensureBlankProject(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  await openManuscript(page);
  await editor(page).fill(STORED);
  // The reload then proves that the sentence is stored.
  await expect(page.getByText(/All changes saved/i)).toBeVisible({ timeout: 15_000 });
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

/** Delivers a newer worker and waits until it is installed. It must not take over by itself. */
async function deliverUpdate(page: Page): Promise<void> {
  deployment.release();
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())?.update();
  });
  // Not waitForFunction: it takes the promise of an async check for a yes.
  await expect
    .poll(
      () =>
        page.evaluate(async () =>
          Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
        ),
      { timeout: 15_000 },
    )
    .toBe(true);
}

const staticCaches = (page: Page) =>
  page.evaluate(async () =>
    (await window.caches.keys()).filter((name) => name.startsWith('worldscript-static-')),
  );

/** Applies a delivered worker the way another tab would, and waits until it has taken over this page. */
async function deployUpdate(page: Page): Promise<void> {
  await deliverUpdate(page);
  const outcome = await page.evaluate(async () => {
    const taken = new Promise<string>((resolve) => {
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve('taken over'), {
        once: true,
      });
      setTimeout(() => resolve('no new worker took over'), 15_000);
    });
    const registration = await navigator.serviceWorker.getRegistration();
    registration?.waiting?.postMessage({ type: 'SKIP_WAITING' });
    return taken;
  });
  expect(outcome).toBe('taken over');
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

const notice = (page: Page) => page.getByTestId('unstored-edits-notice');

/** The old version's caches are already gone here, so the way out must work without them. */
async function expectWayOut(page: Page): Promise<void> {
  expect(await staticCaches(page)).toEqual(['worldscript-static-v99.0.0']);
  await expect(notice(page)).toBeVisible();

  const download = page.waitForEvent('download');
  await notice(page).getByRole('button', { name: 'Download text' }).click();
  const stream = await (await download).createReadStream();
  let text = '';
  for await (const chunk of stream) text += chunk;
  expect(text).toContain(STORED + UNSAVED);

  await notice(page).getByRole('button', { name: 'Save again and update' }).click();
  await expect(notice(page).getByText(/Saving failed again/)).toBeVisible({ timeout: 15_000 });
  expect(await sameDocument(page)).toBe(true);

  await page.evaluate(() => {
    (window as unknown as { storageBroken: boolean }).storageBroken = false;
  });
  const reloaded = page.waitForEvent('framenavigated', { timeout: 20_000 });
  await notice(page).getByRole('button', { name: 'Save again and update' }).click();
  await reloaded;
  await waitForSpaReady(page);
  await openManuscript(page);
  await expect(editor(page)).toHaveValue(STORED + UNSAVED);
  await expect(notice(page)).toHaveCount(0);
}

test.describe('App update that nobody has applied yet', () => {
  test.setTimeout(90_000);

  test('waits next to the running version, survives a reload and starts on request', async ({
    page,
  }) => {
    await startWithStoredText(page);
    const before = await staticCaches(page);
    expect(before).toHaveLength(1);
    await deliverUpdate(page);
    await editor(page).fill(STORED + UNSAVED);
    await expectNoReload(page);
    expect((await staticCaches(page)).sort()).toEqual(
      [...before, 'worldscript-static-v99.0.0'].sort(),
    );

    await page.reload();
    await waitForSpaReady(page);
    const updateNow = page.getByRole('button', { name: 'Update now' });
    await expect(updateNow).toBeVisible({ timeout: 15_000 });
    expect(await staticCaches(page)).toEqual(expect.arrayContaining(before));

    const reloaded = page.waitForEvent('framenavigated', { timeout: 20_000 });
    await updateNow.click();
    await reloaded;
    await waitForSpaReady(page);
    expect(await staticCaches(page)).toEqual(['worldscript-static-v99.0.0']);
    await expect(updateNow).toHaveCount(0);
    await openManuscript(page);
    await expect(editor(page)).toHaveValue(STORED + UNSAVED);
  });
});

test.describe('App update while the connection is gone', () => {
  test.setTimeout(90_000);

  test('a downloaded version starts without a connection and keeps the text', async ({ page }) => {
    await startWithStoredText(page);
    await deliverUpdate(page);
    deployment.close();
    // The connection really is gone: a request no cache answers fails.
    expect(
      await page.evaluate(() =>
        fetch('/sw.js?offline', { method: 'POST' }).then(
          () => 'online',
          () => 'offline',
        ),
      ),
    ).toBe('offline');

    const reloaded = page.waitForEvent('framenavigated', { timeout: 20_000 });
    await page.getByRole('button', { name: 'Update now' }).click();
    await reloaded;
    await waitForSpaReady(page);
    expect(await staticCaches(page)).toEqual(['worldscript-static-v99.0.0']);
    await openManuscript(page);
    await expect(editor(page)).toHaveValue(STORED);
  });
});

test.describe('App update with a second tab', () => {
  test.setTimeout(120_000);

  test('does not start while the other tab holds unstored text, and starts once it is stored', async ({
    page,
    context,
  }) => {
    await startWithStoredText(page);
    const other = await context.newPage();
    await other.goto(deployment.url);
    await waitForSpaReady(other);
    await openManuscript(other);
    await expect(editor(other)).toHaveValue(STORED);
    await breakStorage(other);
    await editor(other).fill(STORED + UNSAVED);

    await page.bringToFront();
    await deliverUpdate(page);
    const updateNow = page.getByRole('button', { name: 'Update now' });
    await updateNow.click();
    await expect(page.getByText(/Another tab still has unsaved changes/)).toBeVisible({
      timeout: 20_000,
    });
    expect(await sameDocument(page)).toBe(true);
    expect(await staticCaches(page)).toHaveLength(2);
    await expect(editor(other)).toHaveValue(STORED + UNSAVED);

    await other.evaluate(() => {
      (window as unknown as { storageBroken: boolean }).storageBroken = false;
    });
    await other.bringToFront();
    await editor(other).fill(`${STORED}${UNSAVED} Now it is.`);
    await expect(other.getByText(/All changes saved/i)).toBeVisible({ timeout: 15_000 });

    await page.bringToFront();
    const reloaded = page.waitForEvent('framenavigated', { timeout: 30_000 });
    await updateNow.click();
    await reloaded;
    await waitForSpaReady(page);
    expect(await staticCaches(page)).toEqual(['worldscript-static-v99.0.0']);
    await openManuscript(page);
    await expect(editor(page)).toHaveValue(`${STORED}${UNSAVED} Now it is.`);
  });
});

test.describe('App update while an edit is not stored', () => {
  test.setTimeout(90_000);

  test('a healthy save still ends in an automatic reload that keeps the text', async ({ page }) => {
    await startWithStoredText(page);
    await editor(page).fill(STORED + UNSAVED);
    const reloaded = page.waitForEvent('framenavigated', { timeout: 20_000 });
    await deployUpdate(page);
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
    await deployUpdate(page);
    await expectNoReload(page);
    await expectWayOut(page);
  });

  test('a hidden tab whose save failed keeps the text when it returns', async ({ page }) => {
    await startWithStoredText(page);
    await breakStorage(page);
    await editor(page).fill(STORED + UNSAVED);
    await setVisibility(page, 'hidden');
    await deployUpdate(page);
    await setVisibility(page, 'visible').catch(() => undefined);
    await expectNoReload(page);
    await expectWayOut(page);
  });
});

// QNBS-v3 (#485): an old version that starts after a newer one has updated the database must not offer to delete it.
test('a database updated by a newer version is never offered for deletion', async ({ page }) => {
  await page.goto('/');
  await waitForSpaReady(page);
  // A page without the app, so no open connection holds back the update.
  await page.goto('/manifest.json');
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('worldscript-state-db', 999);
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
        request.onerror = () => reject(request.error);
      }),
  );

  await page.goto('/');
  await expect(page.locator('[data-startup-recovery]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /reload|neu laden/i })).toBeVisible();
});
