/** Pictures of the atlas globe (#1562). Lives on a verify/ branch only. */
import { ensureWelcomePortalEntry, waitForMainChrome } from '../helpers';
import { expect, test } from './verify';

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

test('photograph the globe', async ({ page, walk }) => {
  await page.goto('/');
  await ensureWelcomePortalEntry(page);
  await page
    .getByRole('button', { name: /Projekt öffnen|Open Project|فتح مشروع/i })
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
  await page
    .getByRole('button', { name: walk.t('worlds.explorer.openButton') })
    .first()
    .click();
  const dialog = page.getByRole('dialog', { name: walk.t('worlds.explorer.title') });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: walk.t('worlds.explorer.modeAtlas') }).click();
  await walk.look(page, '1-flat');
  await dialog
    .getByRole('button', { name: walk.t('worlds.explorer.modeGlobe'), exact: true })
    .click();
  const canvas = dialog.getByTestId('atlas-globe-canvas');
  await expect(canvas).toHaveAttribute('data-status', 'ready');
  await walk.look(page, '2-globe');
  await canvas.scrollIntoViewIfNeeded();
  await dialog
    .getByRole('region')
    .first()
    .screenshot({ path: test.info().outputPath('2b-globe-only.png') });
  const next = dialog.getByRole('button', { name: walk.t('worlds.explorer.nextStop') });
  await next.click();
  await next.click();
  await walk.look(page, '3-second-stop');
  await dialog.getByRole('button', { name: walk.t('worlds.explorer.zoomIn') }).click();
  await walk.look(page, '4-zoomed');
  await dialog.getByRole('button', { name: walk.t('worlds.explorer.zoomReset') }).click();
  for (const look of ['appearance-sepia', 'accessibility-high-contrast']) {
    await page.evaluate((name) => document.body.classList.add(name), look);
    await walk.look(page, `5-${look}`);
    await page.evaluate((name) => document.body.classList.remove(name), look);
  }
  // Open and close must not exhaust the browser.
  for (let round = 0; round < 20; round += 1) {
    await dialog
      .getByRole('button', { name: walk.t('worlds.explorer.modeList') })
      .first()
      .click();
    await dialog
      .getByRole('button', { name: walk.t('worlds.explorer.modeGlobe'), exact: true })
      .click();
    await expect(canvas).toHaveAttribute('data-status', 'ready');
  }
  await walk.look(page, '6-after-20-rounds');
});
