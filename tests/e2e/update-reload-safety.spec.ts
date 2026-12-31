/**
 * QNBS-v3 (#518): a real service-worker update against the running app. The tab must never reload on its own while an edit is not stored.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, type Page, test } from '@playwright/test';
import {
  clickNavItem,
  ensureBlankProject,
  savedMark,
  selectEnglish,
  waitForSpaReady,
} from './helpers';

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

const openRequests = new Map<number, { url: string; dest: string; since: number }>();
const finished: { url: string; from: number; to: number }[] = [];
let nextRequest = 0;

async function startDeployment(target: string): Promise<Deployment> {
  let released = false;
  const { hostname, port } = new URL(target);
  const server = http.createServer((request, response) => {
    const id = nextRequest++;
    const since = Date.now();
    openRequests.set(id, {
      url: request.url ?? '',
      dest: String(request.headers['sec-fetch-dest'] ?? ''),
      since,
    });
    response.on('close', () => {
      openRequests.delete(id);
      finished.push({ url: request.url ?? '', from: since, to: Date.now() });
    });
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
  await expect(savedMark(page)).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await waitForSpaReady(page);
  await openManuscript(page);
  await expect(editor(page)).toHaveValue(STORED);
  await page.evaluate(() => {
    (window as unknown as { sameDocument: boolean }).sameDocument = true;
  });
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

test.describe('App update that nobody has applied yet', () => {
  test.setTimeout(180_000);

  test('waits next to the running version, survives a reload and starts on request', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const log = (what: string) => {
        const list = JSON.parse(sessionStorage.getItem('probe') ?? '[]') as string[];
        list.push(`${Date.now()} ${what}`);
        sessionStorage.setItem('probe', JSON.stringify(list));
      };
      log('document');
      const post = ServiceWorker.prototype.postMessage;
      ServiceWorker.prototype.postMessage = function (this: ServiceWorker, message: unknown) {
        log(`ask while ${this.state}`);
        post.call(this, message);
      } as typeof post;
      for (const name of ['sw-update-available', 'sw-update-activating'])
        window.addEventListener(name, () => log(name));
      navigator.serviceWorker.addEventListener('controllerchange', () => log('controllerchange'));
      window.addEventListener('pagehide', () => log('pagehide'));
      void navigator.serviceWorker.getRegistration().then((registration) => {
        const { waiting, active } = registration ?? {};
        waiting?.addEventListener('statechange', () => log(`new worker ${waiting.state}`));
        active?.addEventListener('statechange', () => log(`old worker ${active.state}`));
      });
    });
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

    const cdp = await page.context().newCDPSession(page);
    const versions: string[] = [];
    cdp.on('ServiceWorker.workerVersionUpdated', (event) => {
      for (const v of event.versions)
        versions.push(
          `${Date.now()} v${v.versionId} ${v.runningStatus} ${v.status} clients=${v.controlledClients?.length ?? 0}`,
        );
    });
    await cdp.send('ServiceWorker.enable');
    const reloaded = page
      .waitForEvent('framenavigated', { timeout: 20_000 })
      .then(() => true)
      .catch(() => false);
    const clicked = Date.now();
    const openAtClick = [...openRequests.values()];
    await updateNow.click();
    const ok = await reloaded;
    const took = Date.now() - clicked;
    const report = {
      ok,
      took,
      openAtClick: openAtClick.map((r) => `${r.dest} ${r.url} since ${clicked - r.since} ms`),
      openNow: [...openRequests.values()].map(
        (r) => `${r.dest} ${r.url} since ${Date.now() - r.since} ms`,
      ),
      longAfterClick: finished
        .filter((r) => r.to > clicked && r.to - r.from > 300)
        .map((r) => `${r.url} ${r.from - clicked}..${r.to - clicked}`),
      page: (
        JSON.parse(await page.evaluate(() => sessionStorage.getItem('probe') ?? '[]')) as string[]
      )
        .map(
          (line) => `${Number(line.split(' ')[0]) - clicked} ${line.slice(line.indexOf(' ') + 1)}`,
        )
        .slice(-14),
    };
    console.log(
      `PROBE ${JSON.stringify(ok && took < 2500 ? { ok, took, openAtClick: report.openAtClick } : report)}`,
    );
    if (!ok) {
      const ask = (which: 'active' | 'waiting') =>
        page.evaluate(async (name) => {
          const worker = (await navigator.serviceWorker.getRegistration())?.[name];
          if (!worker) return 'none';
          return new Promise((resolve) => {
            const { port1, port2 } = new MessageChannel();
            port1.onmessage = (event) => resolve(JSON.stringify(event.data));
            setTimeout(() => resolve('no answer'), 3_000);
            worker.postMessage({ type: 'PROBE' }, [port2]);
          });
        }, which);
      const state = () =>
        page
          .evaluate(async () => {
            const r = await navigator.serviceWorker.getRegistration();
            return `active=${r?.active?.state} waiting=${r?.waiting?.state ?? 'none'} caches=${(await window.caches.keys()).filter((n) => n.includes('static')).length}`;
          })
          .catch((error: Error) => `navigated: ${error.message.slice(0, 60)}`);
      const steps: string[] = [`click ${clicked}`, await state()];
      steps.push(`waiting says ${await ask('waiting').catch(String)}`, await state());
      steps.push(`active says ${await ask('active').catch(String)}`);
      await page.waitForTimeout(3_000);
      steps.push(`${Date.now()} after the question to the old one: ${await state()}`);
      await page.reload().catch(() => undefined);
      await page.waitForTimeout(6_000);
      steps.push(`${Date.now()} after a reload: ${await state()}`);
      await page.goto('about:blank');
      await page.waitForTimeout(4_000);
      await page.goto(deployment.url);
      await page.waitForTimeout(4_000);
      steps.push(`${Date.now()} after leaving and coming back: ${await state()}`);
      console.log(`PROBE-STEPS ${JSON.stringify({ steps, versions })}`);
    } else if (Math.random() < 0.1) {
      console.log(`PROBE-GOOD ${JSON.stringify({ clicked, versions })}`);
    }
    expect(ok).toBe(true);
    await waitForSpaReady(page);
    expect(await staticCaches(page)).toEqual(['worldscript-static-v99.0.0']);
    await expect(updateNow).toHaveCount(0);
    await openManuscript(page);
    await expect(editor(page)).toHaveValue(STORED + UNSAVED);
  });
});
