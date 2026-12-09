#!/usr/bin/env node
/**
 * Renders scripts/pwa-assets/icon-monochrome.svg to public/icon-monochrome-512.png with Chromium
 * (the SVG uses a mask that simpler rasterizers ignore). Output: 512x512 PNG with alpha.
 * Prerequisite (once per machine): pnpm exec playwright install chromium
 * Usage: node scripts/pwa-assets/render-monochrome-icon.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const svg = fs.readFileSync(path.join(root, 'scripts/pwa-assets/icon-monochrome.svg'), 'utf8');
const out = path.join(root, 'public/icon-monochrome-512.png');

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
  await page.setContent(
    `<!doctype html><html><body style="margin:0;background:transparent">${svg}</body></html>`,
  );
  const png = await page.screenshot({ type: 'png', omitBackground: true });
  fs.writeFileSync(out, png);
  console.log(`[pwa-assets] wrote ${path.relative(root, out)} (${png.length} bytes)`);
} finally {
  await browser.close();
}
