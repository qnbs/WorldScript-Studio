/**
 * Offline update check on the production build (#485): a downloaded version must start although the connection is gone.
 * The browser tests cannot show this, because the development server precaches no app files.
 *
 * Usage: pnpm run build && node scripts/smoke-offline-update.mjs [dist folder] [Chromium path]
 */
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { chromium } from '@playwright/test';

const DIST = path.resolve(process.argv[2] ?? 'dist');
const NEXT = '99.0.0';
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

const current = JSON.parse(await readFile('package.json', 'utf8')).version;
let released = false;

async function readAsset(name) {
  const file = path.join(DIST, name || 'index.html');
  if (!file.startsWith(DIST + path.sep)) throw new Error('outside the build');
  const body = await readFile(file);
  if (name !== 'sw.js' || !released) return { file, body };
  const next = body.toString().replaceAll(current, NEXT);
  return { file, body: next };
}

/** The build may expect a folder such as /WorldScript-Studio/, so the server answers below it. */
async function findBase() {
  const html = await readFile(path.join(DIST, 'index.html'), 'utf8');
  return html.match(/src="(\/(?:[^"/]+\/)*)assets\//)?.[1] ?? '/';
}

function serve(base) {
  const server = http.createServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    try {
      if (!pathname.startsWith(base)) throw new Error('outside the app');
      const { file, body } = await readAsset(pathname.slice(base.length));
      const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
      response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const expectApp = (page) =>
  page
    .locator('[data-testid="welcome-portal"], #sidebar, [data-tour="nav-mobile"]')
    .first()
    .waitFor({ state: 'visible', timeout: 30_000 });

const staticCaches = (page) =>
  page.evaluate(async () =>
    (await caches.keys()).filter((name) => name.startsWith('worldscript-static-')),
  );

/** Installs the newer worker, which has to wait, and then starts it the way the app does. */
async function downloadUpdate(page) {
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration.update();
    const worker = registration.installing ?? registration.waiting;
    if (!worker) throw new Error('the newer version was not found');
    await new Promise((resolve, reject) => {
      const check = () => {
        if (worker.state === 'installed') resolve();
        if (worker.state === 'redundant') reject(new Error('the newer version did not install'));
      };
      worker.addEventListener('statechange', check);
      check();
    });
  });
}

async function startUpdate(page) {
  await page.evaluate(async () => {
    const { waiting } = await navigator.serviceWorker.getRegistration();
    await new Promise((resolve, reject) => {
      waiting.addEventListener('statechange', () => {
        if (waiting.state === 'activated') resolve();
        if (waiting.state === 'redundant') reject(new Error('the newer version did not start'));
      });
      waiting.postMessage({ type: 'SKIP_WAITING' });
    });
  });
}

/** The worker answers a missing picture with a dark square that fills every corner; the logo has round corners. */
function showsPlaceholder(page, src) {
  return page.evaluate(async (address) => {
    const image = new Image();
    image.src = address;
    await image.decode();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, 1, 1).data[3] === 255;
  }, src);
}

const base = await findBase();
const server = await serve(base);
// Not 127.0.0.1: the worker leaves that address alone, because local AI servers run there.
const url = `http://app.localhost:${server.address().port}${base}`;
const browser = await chromium.launch({
  executablePath: process.argv[3],
});
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(url);
  await expectApp(page);
  // The first start stores every file of the app, which takes a minute on a slow machine.
  await page.waitForFunction(
    () => navigator.serviceWorker.controller?.state === 'activated',
    undefined,
    { timeout: 180_000 },
  );
  released = true;
  await downloadUpdate(page);

  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await startUpdate(page);
  await page.close();

  const offline = await context.newPage();
  await offline.goto(url);
  await expectApp(offline);
  const names = await staticCaches(offline);
  if (names.length !== 1 || !names[0].startsWith(`worldscript-static-v${NEXT}`)) {
    throw new Error(`the newer version is not the one running: ${names.join(', ')}`);
  }
  if (await showsPlaceholder(offline, `${url}favicon.svg`)) {
    throw new Error('the logo is missing without a connection');
  }
  console.log('[offline] PASS: the downloaded version starts without a connection');
} catch (error) {
  console.error('[offline] FAIL:', error);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
