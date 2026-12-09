#!/usr/bin/env node
/**
 * Evidence (evidence branch only): qualifies the deployed PWA with real Chromium.
 * Reads the manifest the way the browser does (Chrome DevTools Protocol), asks Chromium whether the
 * page is installable, fetches every declared image, and reloads the app offline.
 * Headless Chromium has no install dialog, so "installable" here means Chromium reports no
 * installability errors; it does not prove the dialog on a given operating system.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const outDir = path.resolve(process.argv[2] ?? 'report');
fs.mkdirSync(outDir, { recursive: true });

const targets = [
  {
    name: 'pages',
    url: 'https://qnbs.github.io/WorldScript-Studio/',
    base: '/WorldScript-Studio/',
  },
  { name: 'vercel', url: 'https://worldscript-studio.vercel.app/', base: '/' },
];

const report = {};
let failures = 0;
const check = (bucket, label, ok, detail = '') => {
  bucket.checks.push({ label, ok, detail: String(detail).slice(0, 300) });
  if (!ok) failures += 1;
  console.log(
    `${ok ? 'PASS' : 'FAIL'} [${bucket.name}] ${label}${detail ? ` — ${String(detail).slice(0, 200)}` : ''}`,
  );
};

const browser = await chromium.launch();
try {
  for (const target of targets) {
    const bucket = { name: target.name, url: target.url, checks: [] };
    report[target.name] = bucket;
    const context = await browser.newContext({ locale: 'en-US' });
    const page = await context.newPage();
    const swLogs = [];
    const pageErrors = [];
    page.on('console', (message) => {
      const text = message.text();
      if (/\[SW\]|service ?worker|precache/i.test(text))
        swLogs.push(`${message.type()}: ${text.slice(0, 220)}`);
    });
    page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 220)));
    await page.goto(target.url, { waitUntil: 'domcontentloaded' });
    await Promise.race([
      page.locator('#sidebar').waitFor({ state: 'visible', timeout: 30000 }),
      page.getByTestId('welcome-portal').waitFor({ state: 'visible', timeout: 30000 }),
    ]);

    const cdp = await context.newCDPSession(page);
    const parsed = await cdp.send('Page.getAppManifest');
    bucket.manifestUrl = parsed.url;
    bucket.manifestErrors = parsed.errors ?? [];
    check(
      bucket,
      'Chromium parses the manifest without errors',
      (parsed.errors ?? []).length === 0,
      JSON.stringify(parsed.errors ?? []),
    );
    let manifest = {};
    try {
      manifest = JSON.parse(parsed.data ?? '{}');
    } catch (error) {
      check(bucket, 'manifest data is JSON', false, error.message);
    }

    check(
      bucket,
      'identity: id equals scope equals deploy base',
      manifest.id === target.base && manifest.scope === target.base,
      `${manifest.id} | ${manifest.scope}`,
    );
    check(
      bucket,
      'start_url stays inside the scope',
      String(manifest.start_url).startsWith(target.base),
      manifest.start_url,
    );
    check(
      bucket,
      'orientation is unrestricted (any)',
      manifest.orientation === 'any',
      manifest.orientation,
    );
    check(bucket, 'display stays standalone', manifest.display === 'standalone', manifest.display);
    check(
      bucket,
      'no related_applications and web app preferred',
      (manifest.related_applications ?? []).length === 0 &&
        manifest.prefer_related_applications === false,
      JSON.stringify(manifest.related_applications ?? null),
    );
    check(
      bucket,
      'no file handlers declared yet',
      !manifest.file_handlers,
      JSON.stringify(manifest.file_handlers ?? null),
    );
    const purposes = new Set((manifest.icons ?? []).map((icon) => icon.purpose));
    check(
      bucket,
      'icons keep any and maskable and add monochrome',
      ['any', 'maskable', 'monochrome'].every((p) => purposes.has(p)),
      [...purposes].join(','),
    );
    const shots = manifest.screenshots ?? [];
    check(
      bucket,
      'six screenshots, three wide and three narrow',
      shots.length === 6 && shots.filter((s) => s.form_factor === 'wide').length === 3,
      `${shots.length}`,
    );

    const assets = [
      ...(manifest.icons ?? []).map((a) => ({ kind: 'icon', ...a })),
      ...shots.map((a) => ({ kind: 'screenshot', ...a })),
    ];
    for (const asset of assets) {
      const assetUrl = new URL(asset.src, parsed.url).toString();
      const probe = await page.evaluate(async (u) => {
        const response = await fetch(u, { cache: 'no-store' });
        const blob = await response.blob();
        let size = null;
        if (blob.type.startsWith('image/') && blob.type !== 'image/svg+xml') {
          const bitmap = await createImageBitmap(blob);
          size = `${bitmap.width}x${bitmap.height}`;
        }
        return { status: response.status, type: blob.type, bytes: blob.size, size };
      }, assetUrl);
      const sizeOk = asset.sizes === 'any' || probe.size === asset.sizes;
      check(
        bucket,
        `${asset.kind} ${asset.src} is served as declared`,
        probe.status === 200 && probe.type === asset.type && sizeOk,
        `${probe.status} ${probe.type} ${probe.size ?? ''} ${probe.bytes}B`,
      );
    }

    const installability = await cdp.send('Page.getInstallabilityErrors');
    bucket.installabilityErrors = installability.installabilityErrors ?? [];
    check(
      bucket,
      'Chromium reports no installability errors',
      bucket.installabilityErrors.length === 0,
      JSON.stringify(bucket.installabilityErrors),
    );

    // Offline behaviour must be unchanged: once the service worker is ready, an offline reload still boots the shell.
    // Diagnose first: registration state over time, caches, and the app's own [SW] log lines.
    const timeline = [];
    let activated = false;
    for (let second = 0; second <= 90 && !activated; second += 5) {
      const snapshot = await page.evaluate(async () => {
        const registrations = await navigator.serviceWorker.getRegistrations();
        return {
          controller: navigator.serviceWorker.controller?.scriptURL ?? null,
          registrations: registrations.map((r) => ({
            scope: r.scope,
            installing: r.installing?.state ?? null,
            waiting: r.waiting?.state ?? null,
            active: r.active?.state ?? null,
          })),
          caches: await caches.keys(),
        };
      });
      timeline.push({ second, ...snapshot });
      activated = snapshot.registrations.some((r) => r.active === 'activated');
      if (!activated) await page.waitForTimeout(5000);
    }
    bucket.serviceWorkerTimeline = timeline;
    bucket.swLogs = swLogs.slice(0, 40);
    bucket.pageErrors = pageErrors.slice(0, 10);
    console.log(`[${target.name}] sw timeline last: ${JSON.stringify(timeline.at(-1))}`);
    console.log(`[${target.name}] sw logs: ${JSON.stringify(swLogs.slice(0, 12))}`);
    console.log(`[${target.name}] page errors: ${JSON.stringify(pageErrors.slice(0, 5))}`);
    check(
      bucket,
      'service worker activates',
      activated,
      JSON.stringify(timeline.at(-1)?.registrations),
    );
    if (activated) {
      await context.setOffline(true);
      try {
        await page.reload({ waitUntil: 'domcontentloaded' });
        await Promise.race([
          page.locator('#sidebar').waitFor({ state: 'visible', timeout: 20000 }),
          page.getByTestId('welcome-portal').waitFor({ state: 'visible', timeout: 20000 }),
        ]);
        check(bucket, 'offline reload still shows the app', true);
      } catch (error) {
        check(bucket, 'offline reload still shows the app', false, error.message.split('\n')[0]);
      }
      await context.setOffline(false);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(outDir, 'qualification.json'), JSON.stringify(report, null, 2));
console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
