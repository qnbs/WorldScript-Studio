#!/usr/bin/env node
/**
 * Captures the PWA install screenshots from a running production build of the app.
 *
 * The app is loaded with a fresh browser profile and the invented project in
 * scripts/pwa-assets/screenshot-project.json is imported through the real welcome-portal
 * import, so the pictures show genuine UI, never mock-ups and never user data.
 *
 *   node scripts/pwa-assets/capture-screenshots.mjs \
 *     --base-url http://127.0.0.1:4173/WorldScript-Studio/ --out /tmp/shots
 *
 * Output (PNG): wide-*.png at 1280x720, narrow-*.png at 720x1280. Optimise afterwards with
 * `pngquant --quality=70-90 --strip --force --ext .png <files>` and copy into public/screenshots/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function argument(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const baseUrl = argument('base-url', 'http://127.0.0.1:4173/WorldScript-Studio/').replace(
  /\/?$/,
  '/',
);
const outDir = path.resolve(argument('out', path.join(root, 'tests/e2e/results/pwa-shots')));
const projectFile = path.join(root, 'scripts/pwa-assets/screenshot-project.json');

/** @type {{ name: string, viewport: {width:number,height:number}, scale: number, isMobile: boolean, shots: {file:string, url:string, ready: RegExp, settleMs?: number}[] }[]} */
const formFactors = [
  {
    name: 'wide',
    viewport: { width: 1280, height: 720 },
    scale: 1,
    isMobile: false,
    shots: [
      { file: 'wide-manuscript.png', url: '?view=manuscript', ready: /Chapter 1/ },
      { file: 'wide-plot-board.png', url: '#/board', ready: /Chapter 1/ },
      { file: 'wide-dashboard.png', url: '?view=dashboard', ready: /Lantern Tide/ },
      // Probe only (prefixed "probe-", never shipped): does the characters grid ever show names?
      {
        file: 'probe-wide-characters.png',
        url: '?view=characters',
        ready: /Mara Ellory/,
        settleMs: 5000,
      },
    ],
  },
  {
    name: 'narrow',
    viewport: { width: 360, height: 640 },
    scale: 2,
    isMobile: true,
    shots: [
      { file: 'narrow-manuscript.png', url: '?view=manuscript', ready: /Chapter 1/ },
      { file: 'narrow-dashboard.png', url: '?view=dashboard', ready: /Lantern Tide/ },
      { file: 'narrow-plot-board.png', url: '#/board', ready: /Chapter 1/ },
    ],
  },
];

async function dismissOverlays(page) {
  // Best effort: tours, install banners and toasts must not appear in a store picture.
  for (const name of [/^skip/i, /^not now/i, /^later/i, /^dismiss/i, /^got it/i, /^close/i]) {
    const button = page.getByRole('button', { name }).first();
    if (await button.isVisible({ timeout: 300 }).catch(() => false)) {
      await button.click({ timeout: 1500 }).catch(() => {});
    }
  }
  await page.keyboard.press('Escape').catch(() => {});
}

async function waitForShell(page) {
  await Promise.race([
    page.locator('#sidebar').waitFor({ state: 'visible', timeout: 30000 }),
    page.locator('[data-tour="nav-mobile"]').waitFor({ state: 'visible', timeout: 30000 }),
  ]);
}

fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
let failures = 0;
try {
  for (const form of formFactors) {
    const context = await browser.newContext({
      viewport: form.viewport,
      deviceScaleFactor: form.scale,
      isMobile: form.isMobile,
      hasTouch: form.isMobile,
      locale: 'en-US',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    await context.addInitScript(() => {
      localStorage.setItem('worldscript-language', 'en');
    });
    const page = await context.newPage();
    try {
      await page.goto(baseUrl);
      await page.getByTestId('welcome-portal').waitFor({ state: 'visible', timeout: 30000 });
      // The import input lives on the portal's "open existing project" view.
      await page
        .getByRole('button', { name: /open (an )?existing project|open project/i })
        .first()
        .click();
      await page.locator('input[type="file"][accept=".json"]').setInputFiles(projectFile);
      await waitForShell(page);
      // Autosave settles within five seconds; the later URL navigations reload from storage.
      await page.waitForTimeout(7000);
    } catch (error) {
      await page
        .screenshot({ path: path.join(outDir, `failed-import-${form.name}.png`), type: 'png' })
        .catch(() => {});
      throw error;
    }

    for (const shot of form.shots) {
      try {
        await page.goto(new URL(shot.url, baseUrl).toString());
        await waitForShell(page);
        await dismissOverlays(page);
        await page.getByText(shot.ready).first().waitFor({ state: 'visible', timeout: 20000 });
        await page.waitForTimeout(shot.settleMs ?? 1200);
        await dismissOverlays(page);
        // A reload can restore a scroll position; every picture starts at the top of its view.
        await page.evaluate(() => {
          window.scrollTo(0, 0);
          for (const el of document.querySelectorAll('*')) {
            if (el.scrollTop > 0) el.scrollTop = 0;
          }
        });
        await page.waitForTimeout(300);
        const target = path.join(outDir, shot.file);
        await page.screenshot({ path: target, type: 'png' });
        console.log(`[pwa-screenshots] ${shot.file} ${fs.statSync(target).size} bytes`);
      } catch (error) {
        failures += 1;
        console.error(`[pwa-screenshots] FAILED ${shot.file}: ${error.message.split('\n')[0]}`);
        await page
          .screenshot({ path: path.join(outDir, `failed-${shot.file}`), type: 'png' })
          .catch(() => {});
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
}
process.exit(failures === 0 ? 0 : 1);
