#!/usr/bin/env node
/**
 * Makes every logo picture from scripts/pwa-assets/logo.mjs: public/ and src-tauri/icons/.
 * Needs Playwright's Chromium (`pnpm exec playwright install chromium`) and the font Noto Sans.
 * Usage: node scripts/pwa-assets/render-icons.mjs [path of another installed Chromium]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import {
  faviconSvg,
  fullBleedLogo,
  largeLogo,
  linkPreview,
  monochromeLogo,
  smallLogo,
} from './logo.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const logoFor = (size) => (size <= 24 ? smallLogo : largeLogo);
const save = (file, bytes) => {
  fs.writeFileSync(path.join(root, file), bytes);
  console.log(`[logo] ${file} (${bytes.length} bytes)`);
};

async function png(page, svg, width, { height = width, opaque = false } = {}) {
  await page.setViewportSize({ width, height });
  await page.setContent(
    `<!doctype html><body style="margin:0"><style>svg{display:block;width:${width}px;height:${height}px}</style>${svg}</body>`,
  );
  return page.screenshot({ type: 'png', omitBackground: !opaque });
}

/** Windows icon: a directory of PNG pictures. */
function ico(pictures) {
  const header = Buffer.alloc(6 + 16 * pictures.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pictures.length, 4);
  let offset = header.length;
  pictures.forEach(({ size, data }, index) => {
    const at = 6 + 16 * index;
    header.writeUInt8(size % 256, at);
    header.writeUInt8(size % 256, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pictures.map(({ data }) => data)]);
}

const icnsEntry = (type, data) => {
  const header = Buffer.alloc(8);
  header.write(type, 'latin1');
  header.writeUInt32BE(data.length + 8, 4);
  return Buffer.concat([header, data]);
};

/** One colour channel in the run format of old macOS icons, using literal runs only. */
function literalRuns(channel) {
  const parts = [];
  for (let i = 0; i < channel.length; i += 128) {
    const run = channel.subarray(i, i + 128);
    parts.push(Buffer.from([run.length - 1]), run);
  }
  return Buffer.concat(parts);
}

/** macOS stores 16 and 32 pixel icons as separate colour channels plus a mask. */
async function icnsPixels(page, size, colorType, maskType) {
  const data = (await png(page, logoFor(size), size)).toString('base64');
  const pixels = await page.evaluate(
    async ([source, side]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${source}`;
      await image.decode();
      const context = new OffscreenCanvas(side, side).getContext('2d');
      context.drawImage(image, 0, 0);
      return [...context.getImageData(0, 0, side, side).data];
    },
    [data, size],
  );
  const channel = (index) => Buffer.from(pixels.filter((_, i) => i % 4 === index));
  return [
    icnsEntry(colorType, Buffer.concat([0, 1, 2].map((index) => literalRuns(channel(index))))),
    icnsEntry(maskType, channel(3)),
  ];
}

const DESKTOP = {
  '32x32': 32,
  '64x64': 64,
  '128x128': 128,
  '128x128@2x': 256,
  icon: 512,
  StoreLogo: 50,
  ...Object.fromEntries(
    [30, 44, 71, 89, 107, 142, 150, 284, 310].map((n) => [`Square${n}x${n}Logo`, n]),
  ),
};
const ICNS = {
  ic11: 32,
  ic12: 64,
  ic07: 128,
  ic13: 256,
  ic08: 256,
  ic14: 512,
  ic09: 512,
  ic10: 1024,
};

const [executablePath] = process.argv.slice(2);
const browser = await chromium.launch(executablePath ? { executablePath } : {});
try {
  const page = await browser.newPage();
  save('public/favicon.svg', Buffer.from(faviconSvg));
  for (const size of [192, 512]) {
    save(`public/icon-${size}.png`, await png(page, logoFor(size), size));
  }
  save('public/icon-maskable-512.png', await png(page, fullBleedLogo, 512, { opaque: true }));
  save('public/icon-monochrome-512.png', await png(page, monochromeLogo, 512));
  save('public/apple-touch-icon.png', await png(page, fullBleedLogo, 180, { opaque: true }));
  save('public/og-image.png', await png(page, linkPreview, 1200, { height: 630, opaque: true }));

  for (const [name, size] of Object.entries(DESKTOP)) {
    save(`src-tauri/icons/${name}.png`, await png(page, logoFor(size), size));
  }
  const windows = [];
  for (const size of [32, 16, 24, 48, 64, 256]) {
    windows.push({ size, data: await png(page, logoFor(size), size) });
  }
  save('src-tauri/icons/icon.ico', ico(windows));

  const mac = [
    ...(await icnsPixels(page, 16, 'is32', 's8mk')),
    ...(await icnsPixels(page, 32, 'il32', 'l8mk')),
  ];
  for (const [type, size] of Object.entries(ICNS)) {
    mac.push(icnsEntry(type, await png(page, logoFor(size), size)));
  }
  save('src-tauri/icons/icon.icns', icnsEntry('icns', Buffer.concat(mac)));
} finally {
  await browser.close();
}
