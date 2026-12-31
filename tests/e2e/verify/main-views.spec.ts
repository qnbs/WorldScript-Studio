/** Pictures of the start page and the overviews (#1484). Lives on a verify/ branch only. */
import { ensureWelcomePortalEntry, waitForMainChrome } from '../helpers';
import { test } from './verify';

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
  characters: [
    { id: 'c1', name: 'Mira', backstory: 'x', motivation: 'x' },
    { id: 'c2', name: 'Jon' },
  ],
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
    content: 'Mira walks to the harbor. '.repeat(40),
    ...(id ? { sceneLocationId: id } : {}),
  })),
});

for (const locale of ['ar', 'he', 'fi', 'ru']) {
  test.describe(`in ${locale}`, () => {
    test.use({ locale });
    test('photograph the first screens', async ({ page, walk }, info) => {
      test.skip(!info.project.name.endsWith('light-en'), 'once for each device is enough');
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
      await page.waitForTimeout(9_000);
      const size = page.viewportSize() ?? { width: 1280, height: 720 };
      await page.setViewportSize({ width: size.width, height: 2600 });
      for (const view of ['dashboard', 'characters', 'world']) {
        await page.evaluate((name) => {
          location.hash = `#/${name}`;
        }, view);
        await walk.look(page, view);
      }
    });
  });
}
