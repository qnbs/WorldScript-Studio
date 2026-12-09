#!/usr/bin/env node
/** Evidence probe (evidence branch only): why do imported characters render as nameless tiles? */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const baseUrl = 'http://127.0.0.1:4173/WorldScript-Studio/';
const outDir = path.resolve(process.argv[2] ?? 'shots');
fs.mkdirSync(outDir, { recursive: true });
const project = path.resolve('scripts/pwa-assets/screenshot-project.json');
const report = {};

const runs = [
  ['1280x720-reduced', { width: 1280, height: 720 }, 'reduce'],
  ['1440x900-motion', { width: 1440, height: 900 }, 'no-preference'],
];

function inspectCharacters() {
  const matches = [...document.querySelectorAll('main *')].filter(
    (el) => /Mara Ellory/.test(el.textContent ?? '') && el.children.length < 6,
  );
  const card = matches.at(-1);
  const chain = [];
  for (let el = card; el && chain.length < 6; el = el.parentElement) {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    chain.push({
      tag: el.tagName,
      cls: String(el.className).slice(0, 120),
      w: Math.round(rect.width),
      h: Math.round(rect.height),
      display: style.display,
      overflow: style.overflow,
      contentVisibility: style.contentVisibility,
      visibility: style.visibility,
      opacity: style.opacity,
    });
  }
  const names = [...document.querySelectorAll('h2,h3,h4,p,span')].filter(
    (el) =>
      /Mara Ellory|Tobias Venn/.test(el.textContent ?? '') && el.getBoundingClientRect().width > 0,
  );
  return {
    cardFound: Boolean(card),
    text: (card?.textContent ?? '').slice(0, 160),
    chain,
    nameVisibleCount: names.length,
  };
}

const browser = await chromium.launch();
try {
  for (const [label, viewport, reducedMotion] of runs) {
    const context = await browser.newContext({
      viewport,
      reducedMotion,
      locale: 'en-US',
      serviceWorkers: 'block',
    });
    await context.addInitScript(() => localStorage.setItem('worldscript-language', 'en'));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error).slice(0, 300)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text().slice(0, 300));
    });
    await page.goto(baseUrl);
    await page.getByTestId('welcome-portal').waitFor({ state: 'visible', timeout: 30000 });
    await page
      .getByRole('button', { name: /open project/i })
      .first()
      .click();
    await page.locator('input[type="file"][accept=".json"]').setInputFiles(project);
    await page.locator('#sidebar').waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForTimeout(7000);
    await page.goto(`${baseUrl}?view=characters`);
    await page.locator('#sidebar').waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForTimeout(6000);
    report[label] = await page.evaluate(inspectCharacters);
    report[label].errors = errors.slice(0, 8);
    await page.screenshot({ path: path.join(outDir, `probe-${label}.png`) });
    await context.close();
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(outDir, 'probe-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report).slice(0, 1500));
