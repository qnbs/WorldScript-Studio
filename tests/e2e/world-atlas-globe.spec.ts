/**
 * E2E: the globe of the atlas (#1562). Proves in a real browser that a project with placed scenes
 * can be explored on list, flat map and globe, that WebGL2 really draws the route, and that nothing
 * of the globe is loaded before somebody asks for it.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  clickNavItem,
  ensureBlankProject,
  importJsonViaModal,
  selectEnglish,
  waitForSpaReady,
} from './helpers';

const isCI = process.env['CI'] === 'true';
const GLOBE_CODE_RE = /webgl2GlobeRenderer|webgl2Canvas/i;

const PLACES = [
  { id: 'l-harbor', name: 'Harbor', coordinates: { lat: 0, lng: 0 } },
  { id: 'l-gate', name: 'North Gate', coordinates: { lat: 40, lng: 60 } },
  { id: 'l-far', name: 'Far Reef', coordinates: { lat: -5, lng: 175 } },
  { id: 'l-dream', name: 'Dream Spire' },
];
const WORLDS = [
  { id: 'w-gate', name: 'Aethel', locations: PLACES },
  {
    id: 'w-other',
    name: 'Boreal',
    locations: [{ id: 'l-tower', name: 'Tower', coordinates: { lat: 10, lng: 10 } }],
  },
];
const SCENES = [
  { id: 's1', title: 'Departure', sceneLocationId: 'l-harbor' },
  { id: 's2', title: 'Arrival', sceneLocationId: 'l-gate' },
  { id: 's3', title: 'A letter' },
  { id: 's4', title: 'The reef', sceneLocationId: 'l-far' },
  { id: 's5', title: 'Elsewhere', sceneLocationId: 'l-tower' },
];
const NO_WORLD_TEXT = {
  description: '',
  geography: '',
  magicSystem: '',
  culture: '',
  notes: '',
  timeline: [],
};

const PROJECT = JSON.stringify({
  title: 'The Northern Gate',
  logline: '',
  characters: [],
  worlds: WORLDS.map((world) => ({
    ...NO_WORLD_TEXT,
    ...world,
    locations: world.locations.map((place) => ({ description: '', type: 'city', ...place })),
  })),
  manuscript: SCENES.map((scene) => ({ ...scene, content: `${scene.title} text.` })),
});

async function openAtlas(page: Page): Promise<Locator> {
  await page.goto('/');
  await waitForSpaReady(page);
  await selectEnglish(page);
  await ensureBlankProject(page);
  await importJsonViaModal(page, { name: 'gate.json', buffer: Buffer.from(PROJECT) });
  const imported = page.getByText('Project imported successfully', { exact: true }).first();
  await expect(imported).toBeVisible({ timeout: 15000 });
  await clickNavItem(page, /World Building/i);
  await page.getByRole('button', { name: /Explore places & routes/i }).click();
  const dialog = page.getByRole('dialog', { name: /Fictional Atlas & Scene Routes/i });
  await expect(dialog).toBeVisible();
  return dialog;
}

const globeCanvas = (dialog: Locator) => dialog.getByTestId('atlas-globe-canvas');
/** The marker on the map; the route beside it has a button with the same name. */
const marker = (dialog: Locator, name: string) =>
  dialog.getByRole('region', { name: /planar atlas|Globe of/i }).getByRole('button', { name });

/** Pixels in the picture of the globe that have the color of a theme token. */
async function countPixels(page: Page, canvas: Locator, token: string): Promise<number> {
  const picture = (await canvas.screenshot()).toString('base64');
  return page.evaluate(
    async ({ data, name }) => {
      const hex = getComputedStyle(document.body).getPropertyValue(name).trim();
      const wanted = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
      const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
      if (!context) return -1;
      context.drawImage(bitmap, 0, 0);
      const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
      let count = 0;
      for (let at = 0; at < pixels.length; at += 4) {
        if (wanted.every((value, i) => Math.abs((pixels[at + i] ?? 0) - value) <= 6)) count += 1;
      }
      return count;
    },
    { data: picture, name: token },
  );
}

test.beforeEach(({ page: _page }) => {
  test.skip(!isCI, 'CI-only E2E suite');
});

test.describe('Atlas on a phone (#1582)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('shows the whole map without scrolling, upright and on its side', async ({ page }) => {
    const dialog = await openAtlas(page);
    const show = async (mode: string, region: RegExp) => {
      await dialog.getByRole('button', { name: mode, exact: true }).click();
      const map = dialog.getByRole('region', { name: region });
      await expect(map).toBeInViewport({ ratio: 1 });
      return map;
    };
    const box = async (part: Locator) => {
      const found = await part.boundingBox();
      if (!found) throw new Error('not on the page');
      return found;
    };
    const flat = await show('Flat 2D atlas', /Fictional planar atlas/i);
    // The reef lies at the edge of the map, and its name is still readable.
    const [map, reef] = [await box(flat), await box(marker(dialog, 'Far Reef (Aethel)'))];
    expect(reef.x + reef.width).toBeLessThanOrEqual(map.x + map.width);
    // The place a writer taps is described before the legend and the long lists.
    await marker(dialog, 'Harbor (Aethel)').click();
    const chosen = await box(dialog.getByRole('heading', { name: /Harbor/ }).first());
    expect(chosen.y).toBeLessThan((await box(dialog.getByText('Legend', { exact: true }))).y);
    await show('Globe', /Globe of Aethel/i);

    await page.setViewportSize({ width: 844, height: 390 });
    await show('Flat 2D atlas', /Fictional planar atlas/i);
    await show('Globe', /Globe of Aethel/i);
  });
});

test.describe('Atlas globe (#1562)', () => {
  test('loads on request, draws the route with WebGL2 and follows it into the scene', async ({
    page,
  }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(request.url()));
    const globeRequests = () => requested.filter((url) => GLOBE_CODE_RE.test(url));
    const dialog = await openAtlas(page);

    await dialog.getByRole('button', { name: /Flat 2D atlas/i }).click();
    await expect(dialog.getByRole('region', { name: /Fictional planar atlas/i })).toBeVisible();
    // The other world has its own coordinates, so its tower is not on this map.
    await expect(marker(dialog, 'Tower (Boreal)')).toHaveCount(0);
    expect(globeRequests()).toEqual([]);

    await dialog.getByRole('button', { name: 'Globe', exact: true }).click();
    const canvas = globeCanvas(dialog);
    await expect(canvas).toHaveAttribute('data-status', 'ready');
    expect(globeRequests().length).toBeGreaterThan(0);
    await expect(marker(dialog, 'Harbor (Aethel)')).toBeVisible();
    await expect(dialog.getByText(/Places not in view: 1/)).toBeVisible();
    expect(await countPixels(page, canvas, '--sc-accent')).toBeGreaterThan(100);

    // By keyboard along the route; the reef lies on the back until the globe has turned.
    await dialog.getByRole('button', { name: 'Next stop' }).focus();
    for (const stop of ['Scene 1 · Departure', 'Scene 2 · Arrival', 'Scene 4 · The reef']) {
      await page.keyboard.press('Enter');
      await expect(dialog.getByText(`of 4: ${stop}`)).toBeVisible();
    }
    await expect(canvas).toHaveAttribute('data-center', '-5.0,175.0');
    await expect(marker(dialog, 'Far Reef (Aethel)')).toBeVisible();
    // The third scene has no place, so the way to the reef is a dashed line in another color.
    expect(await countPixels(page, canvas, '--sc-warning-fg')).toBeGreaterThan(20);

    await dialog.getByRole('button', { name: 'Place list & route' }).click();
    await expect(canvas).toHaveCount(0);
    await dialog
      .getByRole('button', { name: /Open in manuscript/i })
      .first()
      .click();
    await expect(page.getByTestId('manuscript-editor-textarea').first()).toHaveValue(
      /The reef text/,
    );
  });

  test('keeps the selection when the globe cannot load, and loads it on a second try', async ({
    page,
  }) => {
    await page.route(GLOBE_CODE_RE, (route) => route.abort());
    const dialog = await openAtlas(page);
    await dialog.getByRole('button', { name: /North Gate · Aethel/ }).click();
    await dialog.getByRole('button', { name: 'Globe', exact: true }).click();
    await expect(dialog.getByText(/The globe could not be loaded/)).toBeVisible();

    await page.unroute(GLOBE_CODE_RE);
    await dialog.getByRole('button', { name: 'Try again' }).click();
    await expect(globeCanvas(dialog)).toHaveAttribute('data-status', 'ready');
    await expect(globeCanvas(dialog)).toHaveAttribute('data-center', '40.0,60.0');
    await expect(marker(dialog, 'North Gate (Aethel)')).toHaveAttribute('aria-pressed', 'true');
  });
});
