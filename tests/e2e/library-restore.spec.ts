import { expect, test } from '@playwright/test';
import { clickNavItem } from './helpers';
import {
  downloadLibrary,
  importProjectFile,
  openLibrary,
  restoreAndReload,
  startAtDataSettings,
} from './libraryBackupSteps';

const isCI = process.env['CI'] === 'true';
// QNBS-v3: a 1x1 PNG, so the restored picture has to be a real one the browser can draw.
const PICTURE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const NOVEL = JSON.stringify({
  title: 'The Lighthouse',
  logline: 'A keeper waits.',
  manuscript: [{ id: 's1', title: 'One', content: 'The lamp went out.' }],
  characters: [{ id: 'c1', name: 'Mara', avatarBase64: PICTURE }],
  worlds: [],
});

test('an encrypted library backup comes back on an empty profile', async ({ page, browser }) => {
  test.skip(!isCI, 'CI-only E2E suite');
  test.slow();
  await startAtDataSettings(page);
  await importProjectFile(page, NOVEL);
  const backup = await downloadLibrary(page);

  const context = await browser.newContext();
  const fresh = await context.newPage();
  await startAtDataSettings(fresh);
  const dialog = await openLibrary(fresh, backup, 'wrong');
  await expect(dialog.getByRole('alert')).toContainText('The passphrase is wrong');

  await openLibrary(fresh, backup);
  await expect(dialog.getByRole('radio', { name: /The Lighthouse/ })).toBeChecked();
  await expect(dialog.getByText(/pictures: 1/)).toBeVisible();
  await restoreAndReload(fresh);

  await clickNavItem(fresh, /Dashboard/i);
  await expect(fresh.locator('#projectTitle')).toHaveValue('The Lighthouse');
  await clickNavItem(fresh, /Characters/i);
  const picture = fresh.locator('img[src^="data:image/png"]').first();
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  await context.close();
});
