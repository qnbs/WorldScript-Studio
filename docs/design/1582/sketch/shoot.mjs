// Renders the sketches to PNG: node shoot.mjs <out> name=query@width[xheight] ...
import { existsSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

// Options: --chrome <path to a browser>, --tabs <pages at the same time>
const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args.splice(i, 2)[1];
};
const chrome = option('chrome');
const tabs = Number(option('tabs') ?? 1);
const [out, ...jobs] = args;
const say = (...words) => process.stdout.write(`${words.join(' ')}\n`);
const root = path.resolve(import.meta.dirname, '../../../..');
const base = 'http://sketch.local/docs/design/1582/sketch/';
const TYPES = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.woff2': 'font/woff2',
};
const browser = await chromium.launch({
  ...(chrome && { executablePath: chrome }),
});
const started = Date.now();
const work = async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const [, name, query, w, h] = job.match(/^([^=]+)=(.*)@(\d+)(?:x(\d+))?$/);
    const width = +w;
    const page = await browser.newPage({
      viewport: { width, height: +(h ?? (width < 768 ? 844 : 800)) },
      deviceScaleFactor: width < 768 ? 2 : 1,
    });
    page.on('pageerror', (e) => say(name, 'ERROR', e.message));
    page.on('console', (m) => m.type() === 'error' && say(name, m.text()));
    await page.route('http://sketch.local/**', (route) => {
      const file = path.join(root, decodeURIComponent(new URL(route.request().url()).pathname));
      return existsSync(file)
        ? route.fulfill({ path: file, contentType: TYPES[path.extname(file)] })
        : route.abort();
    });
    await page.goto(`${base}${query.startsWith('b.html') ? query : `index.html?${query}`}`);
    await page
      .waitForSelector('body[data-ready]', { timeout: 15000 })
      .catch(() => say(name, 'not ready'));
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) say(name, `scrolls sideways by ${over}`);
    await page.evaluate(() => document.body.classList.add('full'));
    await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
    await page.close();
    say(name, `${((Date.now() - started) / 1000).toFixed(1)} s`);
  }
};
await Promise.all(Array.from({ length: tabs }, work));
await browser.close();
