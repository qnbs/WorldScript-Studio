/** Pictures of the atlas with the map first (#1582). Lives on a verify/ branch only. */
import type { Locator, Page } from '@playwright/test';
import { ensureWelcomePortalEntry, waitForMainChrome } from '../helpers';
import { expect, test } from './verify';

interface Walk {
  t: (key: string) => string;
  look: (page: Page, name: string) => Promise<void>;
}

const place = (id: string, name: string, lat?: number, lng?: number) => ({
  id,
  name,
  description: '',
  type: 'city',
  ...(lat === undefined ? {} : { coordinates: { lat, lng } }),
});
const world = (id: string, name: string, locations: unknown[]) => ({
  id,
  name,
  description: '',
  geography: '',
  magicSystem: '',
  culture: '',
  notes: '',
  timeline: [],
  locations,
});
const ROUTE = ['h', 'n', '', 's', 'r', 'f', 'h', 't'];
const PROJECT = JSON.stringify({
  title: 'Nordtor',
  logline: '',
  characters: [],
  worlds: [
    world('w1', 'Aethel', [
      place('h', 'Hafen', 12, 5),
      place('n', 'Nordtor', 58, 38),
      place('s', 'Schreinhöhle', -20, 48),
      place('r', 'Riffbucht', -34, -28),
      place('f', 'Ferninsel', -5, 175),
      place('m', 'Markt', 14, 8),
      place('u', 'Traumturm'),
    ]),
    world('w2', 'Boreal', [place('t', 'Turm', 10, 10)]),
  ],
  manuscript: ROUTE.map((id, i) => ({
    id: `s${i}`,
    title: `Szene ${i + 1}`,
    content: '',
    ...(id ? { sceneLocationId: id } : {}),
  })),
});

async function openAtlas(page: Page, walk: Walk): Promise<Locator> {
  await page.goto('/');
  await ensureWelcomePortalEntry(page);
  await page
    .getByRole('button', { name: walk.t('portal.welcome.openProject') })
    .first()
    .click();
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: 'nordtor.json',
    mimeType: 'application/json',
    buffer: Buffer.from(PROJECT),
  });
  await waitForMainChrome(page);
  await page.evaluate(() => {
    location.hash = '#/world';
  });
  // The message of the import must not cover the pictures.
  await page.waitForTimeout(9_000);
  await page
    .getByRole('button', { name: walk.t('worlds.explorer.openButton') })
    .first()
    .click();
  const dialog = page.getByRole('dialog', { name: walk.t('worlds.explorer.title') });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function photograph(page: Page, walk: Walk) {
  const dialog = await openAtlas(page, walk);
  const press = (key: string) =>
    dialog
      .getByRole('button', { name: walk.t(key), exact: true })
      .first()
      .click();
  const canvas = dialog.getByTestId('atlas-globe-canvas');
  await walk.look(page, '1-list');
  await press('worlds.explorer.modeAtlas');
  await walk.look(page, '2-flat');
  await press('worlds.explorer.modeGlobe');
  await expect(canvas).toHaveAttribute('data-status', 'ready');
  await walk.look(page, '3-globe');
  await press('worlds.explorer.modeAtlas');
  await dialog
    .getByRole('region')
    .first()
    .getByRole('button', { name: /Nordtor/ })
    .click();
  await walk.look(page, '4-chosen');
  await dialog.getByText(walk.t('worlds.explorer.disclaimer')).scrollIntoViewIfNeeded();
  await walk.look(page, '5-end');
  const filters = dialog.getByRole('button', { name: walk.t('worlds.explorer.filters') });
  await filters.click();
  await dialog
    .getByRole('combobox', { name: walk.t('worlds.explorer.filterWorld'), exact: true })
    .selectOption('w1');
  await dialog.getByRole('spinbutton', { name: walk.t('worlds.explorer.filterToScene') }).fill('5');
  await walk.look(page, '6-filters-open');
  await filters.click();
  await walk.look(page, '7-filters-closed');
  for (const [name, width, height] of [
    ['360', 360, 740],
    ['landscape', 844, 390],
    ['tablet', 768, 1024],
    // 1280 x 800 at 200 % zoom has this many CSS pixels.
    ['zoom200', 640, 400],
  ] as const) {
    await page.setViewportSize({ width, height });
    await filters.scrollIntoViewIfNeeded();
    await walk.look(page, `8-${name}`);
  }
}

test('photograph the atlas', async ({ page, walk }) => {
  await photograph(page, walk);
});

for (const locale of ['ar', 'ja']) {
  test.describe(`in ${locale}`, () => {
    test.use({ locale });
    test('photograph the atlas', async ({ page, walk }, info) => {
      test.skip(!info.project.name.endsWith('light-en'), 'once for each device is enough');
      await photograph(page, walk);
    });
  });
}
