/**
 * Visual regression — baseline PNGs live next to this spec (`*-snapshots/`).
 * The limits leave no room for another font or renderer, so a baseline must come from the CI runner. For an intended
 * change: `pnpm run vrt:review <run id>`, look at the differences, then again with `--apply`.
 */
import { expect, test } from '@playwright/test';
import {
  clickNavItem,
  ensureBlankProject,
  importJsonViaModal,
  selectEnglish,
  waitForSpaReady,
} from './helpers';

// QNBS-v3: Skip in the main E2E job (PLAYWRIGHT_SKIP_VRT=true) — handled by the dedicated VRT job
// that serves the production dist build. Running against the dev server here would compare against
// production-build baselines and always mismatch on unrelated HMR/port differences.

// QNBS-v3: fully-qualified, VRT-local entry, deliberately bypassing the shared baseURL — every other e2e spec's page.goto('/') targets Vite's dev server (which serves at root regardless), while VRT's static server genuinely serves the app under this GH-Pages-style subpath, so scoping this here avoids any risk to the rest of the suite's navigation.
const APP_ENTRY = 'http://127.0.0.1:3000/WorldScript-Studio/';

/** A project whose dashboard shows every count, a goal, a week of writing and a title that needs two lines on a phone. */
const DASHBOARD_PROJECT = JSON.stringify({
  title: 'The Lighthouse Keeper of Saint Alban',
  logline: 'A keeper finds the log of a ship that never arrived.',
  manuscript: ['The Storm', 'The Log', 'The Harbour'].map((title, at) => ({
    id: `scene-${at}`,
    title,
    content:
      'The lamp turned slowly above the dark water, and nobody on the shore looked up. '.repeat(20),
  })),
  characters: [
    { id: 'c1', name: 'Mara' },
    { id: 'c2', name: 'Idris' },
  ],
  worlds: [{ id: 'w1', name: 'Saint Alban', description: 'An island' }],
  projectGoals: { totalWordCount: 1000, targetDate: '2026-02-14' },
  writingHistory: [
    { date: '2026-01-13', words: 240 },
    { date: '2026-01-14', words: 410 },
    { date: '2026-01-15', words: 180 },
  ],
});

test.use({ viewport: { width: 1280, height: 720 } });

// biome-ignore lint/correctness/noEmptyPattern: Playwright requires destructuring for fixture args; no fixture needed here
test.beforeEach(async ({}, testInfo) => {
  test.skip(
    !!process.env['PLAYWRIGHT_SKIP_VRT'],
    'VRT handled by dedicated VRT job (PLAYWRIGHT_SKIP_VRT=true in e2e job)',
  );
  test.skip(
    testInfo.project.name !== 'chromium',
    'Desktop 1280×720 baseline only (see playwright.config projects)',
  );
});

// QNBS-v3: proves the served page is actually WorldScript Studio before any screenshot — a static-file-server fallback (e.g. an http-server directory listing) has a visible <body> too, so a body-visibility check alone can't tell the two apart; waitForSpaReady's own landmarks (#sidebar/nav-mobile/welcome-portal) already can't exist on a listing page, and the title/text checks below are an independent second signal.
async function assertRealAppLoaded(page: import('@playwright/test').Page) {
  await waitForSpaReady(page);
  await expect(page).not.toHaveTitle(/Index of/i);
  await expect(page.locator('body')).not.toContainText('Index of /');
}

async function openBlankProject(page: import('@playwright/test').Page) {
  await page.goto(APP_ENTRY, { waitUntil: 'domcontentloaded' });
  await assertRealAppLoaded(page);
  await selectEnglish(page);
  await ensureBlankProject(page);
}

async function openView(page: import('@playwright/test').Page, navItem: RegExp) {
  await openBlankProject(page);
  await clickNavItem(page, navItem);
}

async function settle(page: import('@playwright/test').Page) {
  await page.waitForLoadState('load');
  // A view that is still loading would make the spinner the reference image.
  await expect(page.locator('#main-content [role="status"] .animate-spin')).toHaveCount(0);
  // The save status comes and goes with the autosave and moves the search field, so it would make the image depend on timing.
  await page.addStyleTag({
    content: '[data-testid="save-status"] { display: none !important; }',
  });
  // QNBS-v3 (#1416): a font subset is requested only once its characters are laid out, so fonts.ready alone can resolve before that request starts.
  await page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    do {
      await frame();
      await frame();
      await document.fonts.ready;
    } while (document.fonts.status !== 'loaded');
    await frame();
    // Cards fade in one after another; a picture taken in between shows them at a wrong place.
    const finite = document
      .getAnimations()
      .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime));
    await Promise.all(finite.map((a) => a.finished.catch(() => undefined)));
  });
}

// QNBS-v3 (#1416): measured on six CI runners: finished views of one build differ by 0 pixels, one missing navigation symbol by 14 to 112 (antialiased pixels do not count). The former 12,000 hid such defects.
const opts = {
  threshold: 0.1,
  maxDiffPixels: 8,
  animations: 'disabled' as const,
  timeout: 30_000,
};

test.describe('Visual regression', () => {
  // QNBS-v3: APP_ENTRY, not '/' — an absolute-path goto discards the shared baseURL's entire path per the URL spec, landing on the static server's bare root instead of the app (this was the root cause of every VRT baseline actually being an http-server directory listing).
  test('home / dashboard loads', async ({ page }) => {
    await page.goto(APP_ENTRY, { waitUntil: 'domcontentloaded' });
    await assertRealAppLoaded(page);
    await settle(page);
    await expect(page).toHaveScreenshot('home.png', opts);
  });

  // QNBS-v3: '#view=writer' was never a real route (no code in the app parses it) — reuses the same clickNavItem/ensureBlankProject navigation every other e2e spec already relies on, instead of a URL fragment the router never read. 'manuscript' and 'writer' are distinct views (types.ts's View union); the canonical nav match for the actual Writer/editor view used across the rest of this suite (writer.spec.ts et al.) is /AI Writing Studio|Writer/i, not /Manuscript/i.
  test('writer view loads', async ({ page }) => {
    await openView(page, /AI Writing Studio|Writer/i);
    // QNBS-v3: proves the Writer view specifically loaded, not just "some" app view — a screenshot diff alone can silently under-detect a wrong destination when both the wrong and right pages happen to be sparse enough to fall under the pixel-diff threshold.
    await expect(page.getByTestId('writer-studio-editor').first()).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot('writer.png', opts);
  });

  test('characters view loads', async ({ page }) => {
    await openView(page, /Characters/i);
    // QNBS-v3: proves the Characters view specifically loaded — see the writer test's identical rationale above.
    await expect(page.getByRole('button', { name: /Add Manually/i })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot('characters.png', opts);
  });

  test('settings view loads', async ({ page }) => {
    await openView(page, /Settings/i);
    // QNBS-v3: proves the Settings view specifically loaded — see the writer test's identical rationale above.
    await expect(
      page.locator('#main-content').getByRole('heading', { name: 'Settings', exact: true }),
    ).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot('settings.png', opts);
  });

  // At 720 px the navigation scrolls, so the views above never show its last symbols.
  // QNBS-v3 (#1416): three device pixels per CSS pixel, because a missing part of a 16 px symbol stays below the limit at one.
  test('navigation shows every symbol', async ({ browser }) => {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 1600 },
      deviceScaleFactor: 3,
    });
    await openBlankProject(page);
    const sidebar = page.locator('#sidebar');
    const items = sidebar.locator('button:has(svg)');
    expect(await items.count()).toBeGreaterThan(8);
    for (const item of await items.all()) await expect(item).toBeInViewport({ ratio: 1 });
    await settle(page);
    await expect(sidebar).toHaveScreenshot('navigation.png', { ...opts, scale: 'device' });
    await page.close();
  });
});

test.describe('Start page of an open project', () => {
  // The greeting, the days left and the week of writing depend on the time.
  test.use({ timezoneId: 'UTC', locale: 'en-US' });

  for (const [name, viewport] of [
    ['dashboard', { width: 1280, height: 1000 }],
    // Taller than a phone, so that the count cards are in the picture.
    ['dashboard-phone', { width: 390, height: 1500 }],
  ] as const) {
    test(`${name} of an open project`, async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-01-15T10:00:00Z'));
      await openBlankProject(page);
      await importJsonViaModal(page, {
        name: 'dashboard.json',
        buffer: Buffer.from(DASHBOARD_PROJECT),
      });
      const imported = page.getByText('Project imported successfully', { exact: true }).first();
      await expect(imported).toBeVisible({ timeout: 15000 });
      await page.setViewportSize(viewport);
      await clickNavItem(page, /^Dashboard$/i);
      await expect(page.locator('#main-content').getByText('The Lighthouse Keeper')).toBeVisible();
      // The message of the import covers the lower bar of a phone.
      await expect(imported).toBeHidden({ timeout: 15000 });
      await settle(page);
      await expect(page).toHaveScreenshot(`${name}.png`, opts);
    });
  }
});
