/**
 * E2E: coordinates typed by a writer on their whole way (#1562): import, typing, autosave, reload,
 * encrypted library backup and restore on an empty profile. The two project files at the end are
 * compared, so a field that gets lost on the way fails here.
 */
import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { clickNavItem, waitForSpaReady } from './helpers';
import {
  downloadLibrary,
  importProjectFile,
  openDataSettings,
  openLibrary,
  restoreAndReload,
  startAtDataSettings,
  waitUntilStored,
} from './libraryBackupSteps';

const isCI = process.env['CI'] === 'true';
const place = (id: string, name: string) => ({ id, name, description: 'Old stones', type: 'city' });
const HARBOR = place('l-harbor', 'Harbor');
const GATE = place('l-gate', 'North Gate');
const REEF = place('l-reef', 'Far Reef');

const PROJECT = JSON.stringify({
  title: 'The Northern Gate',
  logline: '',
  characters: [],
  worlds: [
    {
      id: 'w-gate',
      name: 'Aethel',
      description: '',
      geography: '',
      magicSystem: '',
      culture: '',
      notes: '',
      timeline: [],
      locations: [
        HARBOR,
        { ...GATE, coordinates: { lat: 1, lng: 1 } },
        { ...REEF, coordinates: { lat: 90, lng: -180 } },
      ],
    },
  ],
  manuscript: [
    { id: 's1', title: 'Departure', content: 'The gate is shut.', sceneLocationId: 'l-gate' },
  ],
  unknownLegacyFlag: 'keep-me',
});

async function openPlaces(page: Page): Promise<void> {
  await clickNavItem(page, /World Building/i);
  await page
    .getByRole('button', { name: /Aethel/ })
    .first()
    .click();
  await page.getByRole('tab', { name: 'Locations' }).click();
}

const editorButton = (page: Page, name: string) =>
  page.getByRole('button', { name: `Coordinates: ${name}` });

async function leavePlaces(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function readProjectFile(page: Page) {
  await openDataSettings(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Backup' }).click();
  return JSON.parse(await readFile(await (await download).path(), 'utf8'));
}

test('typed coordinates survive reload, backup and restore', async ({ page, browser }) => {
  test.skip(!isCI, 'CI-only E2E suite');
  test.slow();
  await startAtDataSettings(page);
  await importProjectFile(page, PROJECT);
  await openPlaces(page);

  // Only the keyboard: open, both fields, save. The focus comes back to where it started.
  await editorButton(page, 'Harbor').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Latitude')).toBeFocused();
  await page.keyboard.type('52,5200001');
  await page.keyboard.press('Tab');
  await page.keyboard.type('-13.405');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Latitude')).toHaveCount(0);
  await expect(editorButton(page, 'Harbor')).toBeFocused();

  await editorButton(page, 'North Gate').click();
  await page
    .getByRole('form', { name: 'Coordinates: North Gate' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await waitUntilStored(page);

  await page.reload();
  await waitForSpaReady(page);
  await openPlaces(page);
  await editorButton(page, 'Harbor').click();
  await expect(page.getByLabel('Latitude')).toHaveValue('52.5200001');
  await expect(page.getByLabel('Longitude')).toHaveValue('-13.405');
  await page.getByRole('form').getByRole('button', { name: 'Cancel' }).click();
  await leavePlaces(page);

  const original = await readProjectFile(page);
  expect(original.unknownLegacyFlag).toBe('keep-me');
  expect(original.worlds[0].locations).toEqual([
    { ...HARBOR, coordinates: { lat: 52.5200001, lng: -13.405 } },
    GATE,
    { ...REEF, coordinates: { lat: 90, lng: -180 } },
  ]);
  expect(Object.keys(original.worlds[0].locations[1])).not.toContain('coordinates');

  const backup = await downloadLibrary(page);
  const context = await browser.newContext();
  const fresh = await context.newPage();
  await startAtDataSettings(fresh);
  await openLibrary(fresh, backup);
  await restoreAndReload(fresh);

  const restored = await readProjectFile(fresh);
  expect(restored.worlds).toEqual(original.worlds);
  expect(restored.manuscript).toEqual(original.manuscript);
  expect(restored.unknownLegacyFlag).toBe('keep-me');
  await context.close();
});

test('the fields fit a phone', async ({ page }) => {
  test.skip(!isCI, 'CI-only E2E suite');
  await page.setViewportSize({ width: 360, height: 640 });
  await startAtDataSettings(page);
  await importProjectFile(page, PROJECT);
  await openPlaces(page);
  await editorButton(page, 'Harbor').click();
  const form = page.getByRole('form', { name: 'Coordinates: Harbor' });
  await expect(form).toBeVisible();
  expect(await form.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  for (const control of await form.locator('button, input').all()) {
    const box = await control.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
  }
  await form.getByLabel('Latitude').fill('95');
  await form.getByLabel('Longitude').fill('10');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByLabel('Latitude')).toBeFocused();
  await expect(form.getByRole('alert')).toHaveCount(1);
  await expect(form.getByRole('alert')).toBeVisible();
});
