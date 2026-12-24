/**
 * QNBS-v3 (#518): a real service-worker update against the running app. The tab must never reload on its own while an edit is not stored.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, type Page, test } from '@playwright/test';
import { clickNavItem, ensureBlankProject, selectEnglish, waitForSpaReady } from '../helpers';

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
    const upstream = http.request(
      {
        hostname,
        port,
        path: request.url,
        method: request.method,
        headers: { ...request.headers, 'accept-encoding': 'identity' },
      },
      (reply) => {
        const isWorker = request.url?.split('?')[0]?.endsWith('/sw.js');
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
          console.log(
            'PROBE2 served',
            Date.now(),
            port,
            body.match(/APP_VERSION\s+= '[^']+'/)?.[0],
            body.length,
          );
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

type Row = Record<string, string | null | number>;
const observe = (page: Page, sendAt: number[], total: number) =>
  page.evaluate(
    async ({ sendAt, total }) => {
      const rows: Row[] = [];
      const start = performance.now();
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) throw new Error('no registration');
      const version = (w: ServiceWorker | null) =>
        new Promise<string>((resolve) => {
          if (!w) return resolve('none');
          const on = (e: MessageEvent) => {
            if (e.data?.type !== 'SW_VERSION') return;
            navigator.serviceWorker.removeEventListener('message', on);
            resolve(String(e.data.version));
          };
          navigator.serviceWorker.addEventListener('message', on);
          w.postMessage({ type: 'GET_VERSION' });
          setTimeout(() => resolve('no answer'), 700);
        });
      const now = () => Math.round(performance.now() - start);
      navigator.serviceWorker.addEventListener('controllerchange', () =>
        rows.push({ t: now(), event: 'controllerchange' }),
      );
      reg.addEventListener('updatefound', () => rows.push({ t: now(), event: 'updatefound' }));
      const pending = [...sendAt];
      let last = '';
      while (performance.now() - start < total) {
        const states = `i=${reg.installing?.state ?? '-'} w=${reg.waiting?.state ?? '-'} a=${reg.active?.state ?? '-'}`;
        if (states !== last) {
          last = states;
          rows.push({ t: now(), states });
        }
        if (pending.length && now() >= (pending[0] ?? 0)) {
          pending.shift();
          rows.push({
            t: now(),
            waitingVersion: await version(reg.waiting),
            activeVersion: await version(reg.active),
          });
          rows.push({ t: now(), sentTo: reg.waiting ? 'waiting' : 'nobody' });
          reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
        }
        await new Promise((r) => setTimeout(r, 20));
      }
      return rows;
    },
    { sendAt, total },
  );

for (const [name, settle, sendAt] of [
  ['A at once', 0, [0, 9000]],
  ['B settled, at once', 4000, [0, 9000]],
  ['C settled, after 5s', 4000, [5000]],
] as const) {
  test(`probe ${name}`, async ({ page, context }, info) => {
    test.setTimeout(90_000);
    const id = `${name} | ${info.project.name}`;
    let zero = Date.now();
    const lines: string[] = [];
    const note = (text: string) => lines.push(`${Date.now() - zero} ${text}`);
    await startWithStoredText(page);
    await breakStorage(page);
    await page.waitForTimeout(settle);
    const cdp = await context.newCDPSession(page);
    cdp.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
      for (const v of versions)
        note(
          `v${v.versionId} ${v.status}/${v.runningStatus} clients=${v.controlledClients?.length ?? 0}`,
        );
    });
    cdp.on('ServiceWorker.workerErrorReported', ({ errorMessage }) =>
      note(`ERROR ${errorMessage.versionId} ${errorMessage.errorMessage}`),
    );
    await cdp.send('ServiceWorker.enable');
    context.on('console', (m) => {
      if (m.text().includes('Service Worker')) note(`log ${m.text()}`);
    });
    page.on('request', (r) => note(`page request ${r.method()} ${r.url().slice(-70)}`));
    page.on('requestfinished', (r) => note(`page done ${r.url().slice(-70)}`));
    zero = Date.now();
    deployment.release();
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())?.update();
    });
    note('update() returned');
    const rows = await observe(page, [...sendAt], 14_000).catch((e: Error) => [
      { t: -1, event: e.message.slice(0, 80) },
    ]);
    console.log(
      `PROBE2 ${id}\nPROBE2 rows ${JSON.stringify(rows)}\n${lines.map((l) => `PROBE2   ${l}`).join('\n')}`,
    );
  });
}

void [setVisibility, deployUpdate, expectNoReload, expectWayOut, UNSAVED];
